require('dotenv').config()
require('express-async-errors')

const express = require('express')
const fs = require('node:fs')
const db = require('./config/database')
const path = require('path')
const mongoose = require('mongoose')
const cors = require('cors')
const app = express()
const production = process.env.NODE_ENV === 'production'
const clientDirectory = process.env.CLIENT_BUILD_DIR
  ? path.resolve(process.env.CLIENT_BUILD_DIR)
  : path.join(__dirname, '../Client/build')
const clientIndex = path.join(clientDirectory, 'index.html')

if (production) {
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN'
    })
    next()
  })
}

app.get('/healthz', (req, res) => {
  const ready = mongoose.connection.readyState === 1
  res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' })
})

const user = require('./routes/user')
const assignment = require('./routes/Assignment')
const article = require('./routes/article')
const course = require('./routes/course')
const courseModule = require('./routes/courseModule')
const courseModuleItem = require('./routes/courseModuleItem')
const discussionsRouter = require('./routes/Discussions')
const cheatingDetection = require('./routes/cheatingDetection')
const notification = require('./routes/notification')
const lectureRouter = require('./routes/lecture')
const AnnouncementsRouter = require('./routes/announcement')
const assessmentRouter = require('./routes/assessment')
const SubmissionRouter = require('./routes/submissions')
const gradeBookRouter = require('./routes/gradeBook')
const enrollmentRouter = require('./routes/enrollment')
const deadlineRouter = require('./routes/deadlines')
const achievementsRouter = require('./routes/achievementsRouter')
const attachmentsRouter = require('./routes/attachments')

const fileUpload = require('express-fileupload')

app.use(
  fileUpload({
    limits: { fileSize: 10 * 1024 * 1024 },
    abortOnLimit: true
  })
)

if (!production) {
  app.use(express.static(path.join(__dirname, 'view')))
  app.use('/course-file', express.static('course-file'))
  app.use(cors())
}

app.use(express.json())
app.use('/users', user)
app.use('/discussions', discussionsRouter)
app.use('/announcements', AnnouncementsRouter)
app.use('/courses', course)
app.use('/assignment', assignment)
app.use('/cheatingDetection', cheatingDetection)
app.use('/article', article)
app.use('/notification', notification)
app.use('/deadlines', deadlineRouter)
app.use('/:courseId/', gradeBookRouter)
app.use('/:courseId/assessments', assessmentRouter)
app.use('/:courseId/enrollments', enrollmentRouter)
app.use('/:courseId/assessments/:assessmentId/submissions', SubmissionRouter)
app.use('/courses/:courseId/modules', courseModule)
app.use('/courses/:courseId/modules/:moduleId/module-item', courseModuleItem)
app.use('/courses/:courseId/lectures', lectureRouter)
app.use('/achievements', achievementsRouter)
app.use('/attachments', attachmentsRouter)
app.use('/moderation', require('./routes/moderation'))

if (production) {
  app.use('/static', express.static(path.join(clientDirectory, 'static'), {
    index: false,
    setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  }))
  app.use(express.static(clientDirectory, { index: false, cacheControl: false, redirect: false }))
  app.get(/^\/(?:$|login\/?$|register\/?$|forgetpassword\/?$|reset-password\/[^/]+\/?$|app(?:\/.*)?$)/i,
    (req, res, next) => {
      if (!req.accepts('html')) return next()
      res.sendFile(clientIndex, { cacheControl: false })
    })
}

app.use((req, res) => res.status(404).json({ error: 'Not found.' }))

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ error: error.message })
  }
  console.error(error.message)
  return res.status(error.status || 500).json({ error: 'The request could not be completed.' })
})

const start = async () => {
  if (!process.env.SECRET_KEY) throw new Error('Set SECRET_KEY before starting the API.')
  if (production && process.env.SECRET_KEY.length < 32) {
    throw new Error('Production requires a SECRET_KEY of at least 32 characters.')
  }
  if (production && !fs.existsSync(clientIndex)) {
    throw new Error('Build the frontend before starting cloudLearn in production.')
  }
  await mongoose.connect(process.env.MONGODB_ATLAS_URI || db.url, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
    useCreateIndex: true,
    useFindAndModify: false,
    serverSelectionTimeoutMS: 5000
  })
  const port = process.env.PORT || 4000
  const server = app.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log('connected to MongoDB')
    console.log('app is on Port ' + port)
  })
  server.on('error', (error) => {
    console.error('API listener failed:', error.message)
    mongoose.disconnect().finally(() => { process.exitCode = 1 })
  })
  const stop = () => {
    setTimeout(() => process.exit(1), 15000).unref()
    server.close(async () => {
      await mongoose.disconnect()
      process.exit(0)
    })
  }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}

start().catch((error) => {
  console.error('Could not start cloudLearn:', error.message)
  process.exitCode = 1
})
