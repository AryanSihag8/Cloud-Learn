const express = require('express')
const auth = require('../middleware/auth')
const { courseMember, courseStaff } = require('../middleware/courseAccess')
const enrollmentRouter = express.Router({ mergeParams: true })

const {
  getEnrollments,
  updateEnrollment
} = require('../controller/courseController/courseController')

enrollmentRouter.get('/', auth, courseMember, courseStaff, getEnrollments)
enrollmentRouter.post('/', auth, courseMember, courseStaff, updateEnrollment)

module.exports = enrollmentRouter
