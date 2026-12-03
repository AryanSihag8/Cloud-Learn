const onlineGraderUrl = process.env.ONLINE_GRADER_URL
const fileGraderUrl = process.env.FILE_GRADER_URL

const { default: axios } = require('axios')
const {
  pushNotification
} = require('../controller/notificationController/notificationController')
const { Assessment } = require('../models/assessment')
const Course = require('../models/course')
const Submission = require('../models/submission')

const getPdfUrl = (files) => {
  for (const file of files) {
    const index = file.url.lastIndexOf('.')
    const baseFileUrl = ''
    if (file.url.slice(index + 1) === 'pdf')
      return file.url.slice(file.url.indexOf(baseFileUrl) + baseFileUrl.length)
  }
  return ''
}

const autoGrade = async function (courseId, assessmentId) {
  try {
    const submissions = await Submission.find({
      course: courseId,
      assessment: assessmentId,
      submittedAt: { $exists: true }
    })
      .populate('answers.originQuestion')
      .populate('assessment')
      .exec()

    const assessment = await Assessment.findOne({ _id: assessmentId, course: courseId })
      .populate('questions')
      .exec()

    let questionData = []
    for (const question of assessment.questions) {
      questionData.push(question.toObject())
    }

    const localGrading = assessment.submissionType === 'online' &&
      assessment.questions.every((question) => question.type === 'MCQ')
    const questions = new Map(assessment.questions.map((question) => [question.id, question]))
    for (const sub of submissions) {
      if (localGrading) {
        for (const answer of sub.answers) {
          const question = questions.get(answer.originQuestion?.id)
          answer.score = question?.ans === answer.studentAnswer ? question.points : 0
        }
        sub.autoGradingStatus = 'Graded'
        await sub.save()
        continue
      }
      let result
      if (sub.assessment.submissionType === 'online') {
        let questions_arr = []
        for (const answer of sub.answers) {
          questions_arr.push(answer.studentAnswer)
        }
        const graderInput = { modelAns: { data: questionData }, questions_arr }

        result = await axios.post(onlineGraderUrl, graderInput, { timeout: 15000 })
      } else if (sub.assessment.submissionType === 'written') {
        const graderInput = {
          modelAns: { data: questionData },
          studentAns: getPdfUrl(sub.files)
        }

        result = await axios.post(fileGraderUrl, graderInput, { timeout: 15000 })
      }

      sub.answers = result.data[0]
      sub.autoGradingStatus = 'Graded'
      await sub.save()
    }

    const course = await Course.findById(courseId)

    const instructorEnrollments = course?.getInstructors() || []

    for (const enrollment of instructorEnrollments) {
      pushNotification(
        enrollment.user,
        JSON.stringify({
          title: `Auto Grading done for ${assessment.title}`
        })
      )
    }
  } catch (err) {
    console.log(err)

    const course = await Course.findById(courseId)
    const assessment = await Assessment.findById(assessmentId)

    const instructorEnrollments = course?.getInstructors() || []

    for (const enrollment of instructorEnrollments) {
      pushNotification(
        enrollment.user,
        JSON.stringify({
          title: `Auto Grading for ${assessment?.title || 'the assessment'} failed`
        })
      )
    }

    await Submission.updateMany(
      { course: courseId, assessment: assessmentId, autoGradingStatus: 'processing' },
      { autoGradingStatus: 'unGraded' },
      { omitUndefined: true }
    )
  }
}

module.exports = { autoGrade }
