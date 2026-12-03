const express = require('express')
const auth = require('../middleware/auth')
const { courseMember, courseStaff } = require('../middleware/courseAccess')
const gradeBookRouter = express.Router({ mergeParams: true })

const {
  getGradesGradeBook
} = require('../controller/submissionController/submissionController')

const { getOne } = require('../controller/gradesSummaryController')

gradeBookRouter.get('/grade-book', auth, courseMember, courseStaff, getGradesGradeBook)
gradeBookRouter.get('/grade-book-summary', auth, courseMember, getOne)

module.exports = gradeBookRouter
