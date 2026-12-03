const express = require('express')
const auth = require('../middleware/auth')
const { courseMember, courseStaff } = require('../middleware/courseAccess')
const submissionRouter = express.Router({ mergeParams: true })

const {
  getAllSubmissions,
  getOneSubmission,
  createSubmission,
  updateSubmission,
  gradeSubmission,
  deleteAllSubmissions
} = require('../controller/submissionController/submissionController')

submissionRouter.get('/', auth, courseMember, courseStaff, getAllSubmissions)
submissionRouter.get('/:studentId', auth, courseMember, getOneSubmission)
submissionRouter.post('/', auth, courseMember, createSubmission)
submissionRouter.put('/:studentId/', auth, courseMember, updateSubmission)
submissionRouter.put('/:studentId/grade', auth, courseMember, courseStaff, gradeSubmission)

module.exports = submissionRouter
