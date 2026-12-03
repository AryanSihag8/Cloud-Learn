const Announcements = require('../../models/announcement')
const { courseMember, courseStaff } = require('../../middleware/courseAccess')
const { pushNotification } = require('../notificationController/notificationController')

const withAnnouncement = (handler) => async (req, res, next) => {
  try {
    req.announcement = await Announcements.findById(req.params.id || req.body.id)
    if (!req.announcement) return res.status(404).json({ error: 'Announcement not found.' })
    req.params.courseId = req.announcement.course.toString()
    return courseMember(req, res, () => courseStaff(req, res, () => handler(req, res).catch(next)))
  } catch (error) {
    return next(error)
  }
}

const getAllAnnouncements = async (req, res) => {
  res.json(await Announcements.find({ course: req.course.id }).populate('user', 'name username photo').sort({ createdAt: -1 }))
}

const addAnnouncement = async (req, res) => {
  const data = typeof req.body.data === 'string' && req.body.data.trim()
  if (!data) return res.status(400).json({ error: 'Enter an announcement.' })
  const announcement = await Announcements.create({ course: req.course.id, user: req.user.id, data })
  const recipients = req.course.enrollments.filter((entry) => !entry.user.equals(req.user._id))
  await Promise.all(recipients.map((entry) => pushNotification(
    entry.user, JSON.stringify({ title: req.course.name + ' has a new announcement' }), 'admin'
  )))
  return res.status(201).json(await announcement.populate('user', 'name username photo').execPopulate())
}

const removeAnnouncement = withAnnouncement(async (req, res) => {
  await req.announcement.remove()
  res.status(201).send('removed')
})

const editAnnouncement = withAnnouncement(async (req, res) => {
  const data = typeof req.body.new?.data === 'string' && req.body.new.data.trim()
  if (!data) return res.status(400).json({ error: 'Enter an announcement.' })
  req.announcement.data = data
  await req.announcement.save()
  return res.status(201).json(await req.announcement.populate('user', 'name username photo').execPopulate())
})

module.exports = { getAllAnnouncements, addAnnouncement, removeAnnouncement, editAnnouncement }
