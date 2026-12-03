const test = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { randomUUID } = require('node:crypto')
const net = require('node:net')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { MongoClient } = require('mongodb')

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

function smtpFixture(deliver) {
  return net.createServer((socket) => {
    socket.setEncoding('utf8')
    socket.setTimeout(5000, () => socket.destroy())
    socket.write('220 localhost test mail receiver\r\n')
    let pending = ''
    let mail = null
    socket.on('data', (chunk) => {
      pending += chunk
      for (let index = pending.indexOf('\r\n'); index >= 0; index = pending.indexOf('\r\n')) {
        const line = pending.slice(0, index)
        pending = pending.slice(index + 2)
        if (mail !== null) {
          if (line === '.') {
            deliver(mail)
            mail = null
            socket.write('250 delivered\r\n')
          } else mail += line + '\n'
        } else if (line === 'DATA') {
          mail = ''
          socket.write('354 send data\r\n')
        } else if (line === 'QUIT') socket.end('221 bye\r\n')
        else socket.write('250 localhost\r\n')
      }
    })
    socket.on('error', () => {})
  })
}

test('cloudLearn workflows on an isolated MongoDB database', { timeout: 90000 }, async (t) => {
  const mongoOrigin = process.env.CLOUDLEARN_TEST_MONGO || 'mongodb://127.0.0.1:27029'
  const dbName = 'cloudlearn_test_' + randomUUID().replace(/-/g, '')
  assert.match(mongoOrigin, /^mongodb:\/\/127\.0\.0\.1:\d+$/)
  const mongoUrl = mongoOrigin + '/' + dbName
  const client = await MongoClient.connect(mongoUrl, { useUnifiedTopology: true, serverSelectionTimeoutMS: 5000 })
  t.after(async () => {
    try {
      await client.db(dbName).dropDatabase()
    } finally {
      await client.close()
    }
  })

  const received = []
  const smtp = smtpFixture((mail) => received.push(mail))
  const smtpPort = await listen(smtp)
  t.after(() => smtp.close())
  const reserve = net.createServer()
  const port = await listen(reserve)
  await new Promise((resolve, reject) => reserve.close(error => error ? reject(error) : resolve()))

  const base = 'http://127.0.0.1:' + port
  const production = process.env.CLOUDLEARN_TEST_PRODUCTION === '1'
  const instructorCode = randomUUID()
  const server = spawn(process.execPath, ['index.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: port, MONGODB_ATLAS_URI: mongoUrl,
      SECRET_KEY: randomUUID(), SMTP_URL: 'smtp://127.0.0.1:' + smtpPort,
      NODE_ENV: production ? 'production' : 'test', INSTRUCTOR_SIGNUP_CODE: instructorCode,
      RESET_EMAIL_FROM: 'test-sender@example.invalid', APP_ORIGIN: base,
      VAPID_SUBJECT: '', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '',
      RECOMMENDATION_URL: '', ONLINE_GRADER_URL: '', FILE_GRADER_URL: '',
      PLAGIARISM_URL: '', CERTIFICATE_URL: '', PROCTORING_URL: '', MODERATION_URL: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const exited = once(server, 'exit')
  t.after(async () => { server.kill(); await exited })
  let output = ''
  server.stdout.on('data', (chunk) => { output += chunk })
  server.stderr.on('data', (chunk) => { output += chunk })
  for (let attempts = 0; !output.includes('connected to MongoDB'); attempts++) {
    assert.ok(server.exitCode === null && attempts < 100, output)
    await delay(100)
  }

  async function request(method, route, expected, token, body) {
    const headers = {}
    if (token) headers.Authorization = 'Bearer ' + token
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await fetch(base + route, {
      headers, method, body: JSON.stringify(body), signal: AbortSignal.timeout(10000)
    })
    const text = await res.text()
    assert.equal(res.status, expected, method + ' ' + route + ': ' + text.slice(0, 200))
    return res.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text
  }

  const password = 'Lakehouse72!'
  const person = (username, role) => ({
    username, role, name: username, email: username + '@example.invalid',
    mobile: '555-555-0100', password, passwordConfirm: password
  })
  if (production) {
    await t.test('production readiness, same-origin client routing, caching, and instructor invite', async () => {
      assert.deepEqual(await request('GET', '/healthz', 200), { status: 'ok' })
      const root = await fetch(base + '/')
      assert.equal(root.status, 200)
      assert.equal(root.headers.get('cache-control'), 'no-store')
      assert.equal(root.headers.get('x-powered-by'), null)
      const html = await root.text()
      assert.match(html, /<title>cloudLearn<\/title>/)
      for (const route of ['/login', '/register', '/reset-password/test-token', '/app/course/example/modules']) {
        const response = await fetch(base + route)
        assert.equal(response.status, 200, route)
        assert.match(response.headers.get('content-type'), /^text\/html/, route)
      }
      const assetPath = html.match(/(?:src|href)="(\/static\/[^"]+)"/)?.[1]
      assert.ok(assetPath)
      const asset = await fetch(base + assetPath)
      assert.equal(asset.status, 200)
      assert.match(asset.headers.get('cache-control'), /immutable/)
      await asset.body.cancel()
      const cors = await fetch(base + '/healthz', { headers: { Origin: 'https://example.invalid' } })
      assert.equal(cors.headers.get('access-control-allow-origin'), null)
      await request('GET', '/users/missing', 404)
      await request('GET', '/assets/missing.js', 404)
      await request('POST', '/users/register', 403, null, person('blocked', 'instructor'))
      await request('POST', '/users/register', 403, null, {
        ...person('blocked', 'instructor'), instructorCode: 'incorrect'
      })
    })
  }
  const teacher = await request('POST', '/users/register', 201, null, {
    ...person('teacher', 'instructor'), instructorCode
  })
  const student = await request('POST', '/users/register', 201, null, person('student', 'student'))
  const peer = await request('POST', '/users/register', 201, null, person('peer', 'student'))
  const T = teacher.token, S = student.token, P = peer.token

  await t.test('account validation, unique login tokens, profile, and logout', async () => {
    await request('POST', '/users/register', 400, null, { ...person('mismatch', 'student'), passwordConfirm: 'different' })
    await request('POST', '/users/register', 400, null, person('admin', 'admin'))
    const login = await request('POST', '/users/login', 200, null, { email: ' STUDENT@EXAMPLE.INVALID ', password })
    assert.notEqual(login.token, S)
    await request('POST', '/users/login', 400, null, { email: student.user.email, password: 'wrong' })
    await request('GET', '/users/me', 200, S)
    await request('GET', '/users/me', 401)
    const updated = await request('PATCH', '/users/me', 201, S, { name: 'QA learner', role: 'admin' })
    assert.equal(updated.user.name, 'QA learner')
    assert.equal(updated.user.role, 'student')
    assert.equal(updated.user.password, undefined)
    await request('POST', '/users/logout', 200, login.token)
    await request('GET', '/users/me', 401, login.token)
    await request('GET', '/users/me', 200, S)
  })

  await t.test('password reset sends mail, persists a new password, and invalidates the old link and session', async () => {
    const response = await request('POST', '/users/recover', 200, null, { email: peer.user.email })
    assert.equal((await request('POST', '/users/recover', 200, null, { email: 'missing@example.invalid' })).message, response.message)
    const token = received[0]?.replace(/=\r?\n/g, '').match(/\/reset-password\/([a-f0-9]{64})/)?.[1]
    assert.ok(token, 'the local SMTP fixture received the reset link')
    const route = '/users/reset/' + token
    await request('GET', route, 200)
    const newPassword = 'SaltedDesk92!'
    await request('POST', route, 200, null, { password: newPassword, passwordConfirm: newPassword })
    await request('GET', route, 400)
    await request('POST', route, 400, null, { password: newPassword, passwordConfirm: newPassword })
    await request('GET', '/users/me', 401, P)
    await request('POST', '/users/login', 400, null, { email: peer.user.email, password })
    await request('POST', '/users/login', 200, null, { email: peer.user.email, password: newPassword })
  })

  let id, c, assessment, draft, studentId = student.user._id
  await t.test('course creation, browsing, enrollment, roster, and settings', async () => {
    await request('POST', '/courses', 403, S, { courseName: 'Wrong role' })
    const list = await request('POST', '/courses', 201, T, { courseName: 'Cloud Computing', description: 'Isolated test course' })
    id = list[0].id
    c = '/courses/' + id
    assert.equal((await request('GET', c, 200, S)).name, 'Cloud Computing')
    await request('GET', c + '/modules', 403, S)
    const enrolled = await request('POST', c + '/enroll', 200, S, { userId: studentId })
    assert.equal(enrolled[0].privilege, 'student')
    const roster = await request('GET', '/' + id + '/enrollments', 200, T)
    assert.ok(roster.some(entry => entry.user._id === studentId))
    await request('POST', '/' + id + '/enrollments', 403, S, {})
    const updated = await request('PUT', c, 200, T, { description: 'Updated' })
    assert.equal(updated.description, 'Updated')
  })

  await t.test('course modules and lecture listing and comments', async () => {
    await request('GET', c + '/modules', 401)
    await request('POST', c + '/modules', 403, S, { title: 'No access' })
    const modulePath = c + '/modules'
    const module = (await request('POST', modulePath, 200, T, { title: 'Networking' })).modules[0]
    await request('PUT', modulePath + '/' + module.id, 200, T, { title: 'Cloud networking' })
    const itemPath = modulePath + '/' + module.id + '/module-item'
    const video = { title: 'Lecture', type: 'video', url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' }
    await request('POST', itemPath, 200, T, video)
    const [lecture] = await request('GET', c + '/lectures', 200, S)
    assert.equal(lecture.videoId, 'aqz-KE-bpKQ')
    const comments = c + '/lectures/' + lecture.id + '/comments'
    const result = await request('POST', comments, 200, S, { comment: 'Helpful' })
    assert.equal((await request('GET', comments, 200, T)).comments[0].comment, 'Helpful')
    await request('DELETE', comments + '/' + result.comments[0].id, 200, S)
    assert.equal((await request('GET', comments, 200, S)).comments.length, 0)
  })

  await t.test('authenticated file uploads, private downloads, and profile photos', async () => {
    const upload = (route, directory, token, contents, name, type) => {
      const form = new FormData()
      if (directory) form.append('directory', directory)
      form.append('file', new Blob([contents], { type }), name)
      return fetch(base + route, { method: 'POST', body: form, headers: { Authorization: 'Bearer ' + token } })
    }
    const path = '/attachments/' + id
    const disallowed = await upload(path, 'modules', S, 'notes', 'notes.txt', 'text/plain')
    assert.equal(disallowed.status, 403)
    const uploadResult = await upload(path, 'modules', T, 'notes', 'notes.txt', 'text/plain')
    assert.equal(uploadResult.status, 201)
    const file = await uploadResult.json()
    await request('GET', file.url, 401)
    assert.equal(await request('GET', file.url, 200, S), 'notes')
    await request('DELETE', file.url, 204, S)
    assert.equal(await request('GET', file.url, 200, T), 'notes')
    const scoreUpload = await upload(path, 'submissions', S, 'private', 'answer.txt', 'text/plain')
    assert.equal(scoreUpload.status, 201)
    const answer = await scoreUpload.json()
    assert.equal(await request('GET', answer.url, 200, T), 'private')
    const peerLogin = await request('POST', '/users/login', 200, null, { email: peer.user.email, password: 'SaltedDesk92!' })
    await request('POST', c + '/enroll', 200, peerLogin.token, { userId: peer.user._id })
    await request('GET', answer.url, 403, peerLogin.token)
    await request('DELETE', answer.url, 204, S)
    await request('GET', answer.url, 404, T)
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+W0RgAAAAASUVORK5CYII=', 'base64')
    const photo = await upload('/attachments/profile', null, S, pixel, 'avatar.png', 'image/png')
    assert.equal(photo.status, 201)
    const newPhoto = await photo.json()
    assert.equal((await request('GET', '/users/me', 200, S)).photo, newPhoto.url)
    const publicPhoto = await fetch(base + newPhoto.url)
    assert.match(publicPhoto.headers.get('content-type'), /^image\/png/)
    assert.deepEqual(Buffer.from(await publicPhoto.arrayBuffer()), pixel)
  })

  await t.test('discussions, reply editing, announcements, and in-app notifications', async () => {
    const item = await request('POST', '/discussions/add', 201, S, { courseId: id, data: 'Cloud question' })
    const thread = await request('POST', '/discussions/addComment', 201, T, { discussionId: item._id, comment: { data: 'Reply' } })
    const [reply] = thread.comments
    await request('PUT', '/discussions/editComment', 403, S, { discussionId: item._id, old: reply, new: { data: 'No' } })
    const edited = await request('PUT', '/discussions/editComment', 201, T, { discussionId: item._id, old: reply, new: { data: 'Updated reply' } })
    assert.equal(edited.comments[0].data, 'Updated reply')
    assert.ok((await request('GET', '/discussions/getAll/' + id, 200, S)).some(entry => entry._id === item._id))
    await request('DELETE', '/discussions/removeComment/' + item._id + '/' + reply._id, 201, T)
    await request('DELETE', '/discussions/remove/' + item._id, 201, S)
    await request('POST', '/announcements/add', 403, S, { courseId: id, data: 'No access' })
    const announcement = await request('POST', '/announcements/add', 201, T, { courseId: id, data: 'Class begins' })
    const updated = await request('PUT', '/announcements/edit', 201, T, { id: announcement._id, new: { data: 'Class moved' } })
    assert.equal(updated.data, 'Class moved')
    assert.equal((await request('GET', '/announcements/getAll/' + id, 200, S))[0].data, 'Class moved')
    const notes = await request('GET', '/notification/getNotificationsOfUser', 200, S)
    assert.ok(notes.some(note => note.data.includes('new announcement')))
    const reminder = await request('POST', '/notification/createNotification', 201, S, { type: 'alert', data: 'Reminder' })
    await request('DELETE', '/notification/deleteNotification/' + reminder._id, 404, T)
    assert.equal((await request('PUT', '/notification/editNotification', 201, S, {
      oldNot: reminder, newNot: { read: true }
    })).read, true)
    await request('DELETE', '/notification/deleteNotification/' + reminder._id, 201, S)
    await request('POST', '/notification/subscribe', 503, S, {})
    await request('DELETE', '/announcements/remove/' + announcement._id, 201, T)
  })

  await t.test('legacy assignment visibility, date updates, and deletion', async () => {
    const legacy = '/assignment/' + id
    const dates = { startedAt: new Date(Date.now() - 60000), expiredAt: new Date(Date.now() + 60000) }
    const fields = { ...dates, title: 'Old assignment API', totalpoints: 5, visiable: false }
    const assignment = await request('POST', legacy + '/CreateAssignment', 201, T, fields)
    assert.equal((await request('GET', legacy + '/gettingAllAssignment', 200, S)).length, 0)
    await request('PATCH', legacy + '/showAssignment/' + assignment._id, 200, T, {})
    assert.equal((await request('GET', legacy + '/getAssignment/' + assignment._id, 200, S)).title, fields.title)
    const status = await request('PATCH', legacy + '/editStatus/' + assignment._id, 200, T, { status: 'open' })
    assert.equal(status.status, 'open')
    await request('PATCH', legacy + '/editDate/' + assignment._id, 200, T, dates)
    await request('DELETE', legacy + '/deleteAssignment/' + assignment._id, 201, T)
    await request('GET', legacy + '/getAssignment/' + assignment._id, 404, S)
  })

  const onlineAssessment = () => ({
    title: 'Cloud assessment', maxScore: 5, weight: 0.4, questionsType: 'online', submissionType: 'online',
    questions: [{ type: 'MCQ', question_number: 1, question_text: 'Pick A', points: 5, choices: ['A', 'B'], ans: 'A' }]
  })
  await t.test('assignment publishing, hidden answers, draft and submit, manual grades, calendar', async () => {
    const route = '/' + id + '/assessments'
    await request('POST', route, 403, S, onlineAssessment())
    const fields = { ...onlineAssessment(), type: 'Assignment', dueDate: new Date(Date.now() + 600000) }
    const hidden = await request('POST', route, 200, T, { ...fields, visiblity: 'unpublished' })
    assessment = await request('POST', route, 200, T, fields)
    const list = await request('GET', route + '?filter=Assignment', 200, S)
    assert.deepEqual(list.map(item => item.id), [assessment.id])
    assert.equal(list[0].questions[0].ans, undefined)
    await request('GET', route + '/' + hidden.id, 404, S)
    const sub = route + '/' + assessment.id + '/submissions'
    draft = await request('GET', sub + '/' + studentId, 200, S)
    assert.equal(draft.assessment.questions[0].ans, undefined)
    const answers = [{ originQuestion: draft.assessment.questions[0].id, studentAnswer: 'A' }]
    const save = await request('PUT', sub + '/' + studentId, 200, S, { answers })
    assert.equal(save.submittedAt, undefined)
    assert.equal((await request('GET', sub, 200, T)).submissions.length, 0)
    const sent = await request('PUT', sub + '/' + studentId, 200, S, { finished: true })
    assert.ok(sent.submittedAt)
    await request('GET', sub, 403, S)
    const grade = await request('PUT', sub + '/' + studentId + '/grade', 200, T, { score: 5 })
    assert.equal(grade.submissions[0].score, 5)
    assert.equal((await request('GET', '/' + id + '/grade-book', 200, T))[0].student._id, studentId)
    const summary = await request('GET', '/' + id + '/grade-book-summary', 200, S)
    assert.equal(summary.studentGrades[0].student._id, studentId)
    assert.ok((await request('GET', '/deadlines', 200, S)).some(entry => entry.assessmentId === assessment.id))
    assert.ok(Object.keys(await request('GET', '/deadlines/calendar', 200, S)).length)
    await request('DELETE', route + '/' + hidden.id, 204, T)
  })

  await t.test('timed exam, final submission lock, and local multiple-choice auto-grading', async () => {
    const route = '/' + id + '/assessments'
    const exam = await request('POST', route, 200, T, {
      ...onlineAssessment(), type: 'Exam', openAt: new Date(Date.now() - 10000), closeAt: new Date(Date.now() + 600000)
    })
    await request('POST', '/cheatingDetection/checkCheating', 503, S, { examId: exam.id })
    const sub = route + '/' + exam.id + '/submissions'
    const result = await request('GET', sub + '/' + studentId, 200, S)
    assert.equal(result.assessment.status.code, 'open')
    await request('PUT', sub + '/' + studentId, 200, S, {
      answers: [{ originQuestion: exam.questions[0].id, studentAnswer: 'A' }], finished: true
    })
    await request('PUT', sub + '/' + studentId, 409, S, { finished: true })
    await request('GET', route + '/' + exam.id + '/check-plagiarism', 503, T)
    await request('GET', route + '/' + exam.id + '/auto-grade', 200, T)
    let submissions
    for (let i = 0; i < 35; i++) {
      ;({ submissions } = await request('GET', sub, 200, T))
      if (submissions[0].autoGradingStatus === 'Graded') break
      await delay(200)
    }
    assert.equal(submissions[0].autoGradingStatus, 'Graded', output)
    assert.equal(submissions[0].answers[0].score, 5)
  })

  await t.test('written work requires an attachment and can be graded manually', async () => {
    const route = '/' + id + '/assessments'
    const written = await request('POST', route, 200, T, {
      ...onlineAssessment(), type: 'Assignment', title: 'Design an architecture',
      questionsType: 'file', questions: [], submissionType: 'written',
      dueDate: new Date(Date.now() + 600000)
    })
    const path = route + '/' + written.id + '/submissions'
    await request('GET', path + '/' + studentId, 200, S)
    await request('PUT', path + '/' + studentId, 400, S, { finished: true })
    const form = new FormData()
    form.append('directory', 'submissions')
    form.append('file', new Blob(['architecture notes'], { type: 'text/plain' }), 'design.txt')
    const upload = await fetch(base + '/attachments/' + id, {
      method: 'POST', body: form, headers: { Authorization: 'Bearer ' + S }
    })
    assert.equal(upload.status, 201)
    const file = await upload.json()
    const finished = await request('PUT', path + '/' + studentId, 200, S, { files: [file], finished: true })
    assert.equal(finished.files[0].url, file.url)
    await request('DELETE', file.url, 409, S)
    await request('GET', route + '/' + written.id + '/auto-grade', 503, T)
    const grade = await request('PUT', path + '/' + studentId + '/grade', 200, T, { score: 3 })
    assert.equal(grade.submissions[0].score, 3)
  })

  await t.test('article fallback feed, detail, likes, bookmarks, follows, and comments', async () => {
    const article = await request('POST', '/article/newArticle', 201, T, { title: 'Cloud article', text: 'Test content', lang: 'en' })
    const route = '/article/' + article._id
    const feed = await request('GET', '/article/timeline?page=1&limit=10', 200, S)
    assert.equal(feed.articles[0]._id, article._id)
    await request('GET', route, 200, S)
    await request('GET', route + '/like', 201, S)
    await request('GET', route + '/bookMarked', 201, S)
    await request('GET', route + '/followUser', 200, S)
    await request('POST', route + '/addcomment', 200, S, { body: 'Useful' })
    const detail = await request('GET', route, 200, S)
    assert.equal(detail.islike, true)
    assert.equal(detail.isBooked, true)
    assert.equal(detail.isFollow, true)
    const [comment] = detail.comments
    await request('PATCH', route + '/edit/' + comment._id, 200, S, { body: 'Updated' })
    await request('DELETE', route + '/delete/' + comment._id, 200, S)
    await request('DELETE', route + '/unlike', 200, S)
    await request('DELETE', route + '/unBookMarked', 200, S)
    assert.deepEqual(await request('GET', '/article/myBookedMarks', 200, S), [])
    await request('DELETE', route + '/unfollow', 200, S)
    await request('DELETE', '/article/deleteArticle/' + article._id, 403, S)
    await request('DELETE', '/article/deleteArticle/' + article._id, 200, T)
  })

  await t.test('course archive and achievements', async () => {
    await request('POST', c + '/end-course', 204, T)
    assert.equal((await request('GET', '/courses?filter=archived', 200, S))[0].status, 'archived')
    const achievements = await request('GET', '/achievements', 200, S)
    assert.ok(achievements.some(item => item.course.id === id))
    const courses = await request('POST', '/courses', 201, T, { courseName: 'Disposable course' })
    const created = courses.find(item => item.name === 'Disposable course')
    await request('DELETE', '/courses/' + created.id, 204, T)
    assert.ok(!(await request('GET', '/courses', 200, T)).some(item => item.id === created.id))
  })

  await t.test('unconfigured moderation, administrative authorization, and account deletion', async () => {
    assert.deepEqual(await request('POST', '/moderation', 200, S, { text: 'Example text' }), { allowed: true, checked: false })
    const alert = { users: [studentId], notification: { type: 'alert', data: 'Maintenance' } }
    await request('POST', '/notification/broadcastToUsers', 403, S, alert)
    await client.db(dbName).collection('users').updateOne({ email: teacher.user.email }, { $set: { role: 'admin' } })
    await request('POST', '/notification/broadcastToUsers', 201, T, alert)
    assert.ok((await request('GET', '/notification/getNotificationsOfUser', 200, S)).some(note => note.data === 'Maintenance'))
    await request('DELETE', '/notification/deleteNotificationsOfUser', 200, S)
    assert.deepEqual(await request('GET', '/notification/getNotificationsOfUser', 200, S), [])
    await request('DELETE', '/users/me', 200, S)
    await request('GET', '/users/me', 401, S)
    await request('POST', '/users/login', 400, null, { email: student.user.email, password })
  })
})
