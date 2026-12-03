const { Types } = require('mongoose')
const Course = require('../models/course')

const courseMember = async (req, res, next) => {
  try {
    const courseId = req.params.courseId || req.body.courseId
    if (!Types.ObjectId.isValid(courseId)) return res.status(404).json({ error: 'Course not found.' })
    const course = await Course.findById(courseId)
    if (!course) return res.status(404).json({ error: 'Course not found.' })

    const enrollment = course.enrollments.find((entry) => entry.user.equals(req.user._id))
    req.canManageCourse = req.user.role === 'admin' || ['instructor', 'admin'].includes(enrollment?.enrolledAs)
    if (!req.canManageCourse && !enrollment && course.status !== 'archived') {
      return res.status(403).json({ error: 'Enroll in this course first.' })
    }
    req.course = course
    next()
  } catch {
    res.status(500).json({ error: 'Could not load the course.' })
  }
}

const courseStaff = (req, res, next) => {
  if (!req.canManageCourse) return res.status(403).json({ error: 'Course instructor access is required.' })
  next()
}

module.exports = { courseMember, courseStaff }
