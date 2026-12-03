const express = require('express')
const auth = require('../middleware/auth')
const { courseMember } = require('../middleware/courseAccess')
const Attachment = require('../models/attachment')
const User = require('../models/user')
const Submission = require('../models/submission')

const router = express.Router()
const profileTypes = ['image/png', 'image/jpeg', 'image/webp']
const safeName = (name) => name.split(/[/\\]/).pop().replace(/[\x00-\x1f\x7f]/g, '_').slice(0, 180) || 'attachment'

router.post('/profile', auth, async (req, res) => {
  const file = req.files?.file
  if (!file || Array.isArray(file) || !profileTypes.includes(file.mimetype) || file.size > 1024 * 1024) {
    return res.status(400).json({ error: 'Choose a JPG, PNG, or WebP image under 1 MB.' })
  }
  const photo = await Attachment.create({
    owner: req.user.id, directory: 'profile', name: safeName(file.name), contentType: file.mimetype, data: file.data
  })
  const url = '/attachments/profile/' + photo.id
  const previous = req.user.photo
  try {
    await User.updateOne({ _id: req.user.id }, { $set: { photo: url } })
  } catch (error) {
    await photo.remove()
    throw error
  }
  if (previous?.startsWith('/attachments/profile/')) {
    const id = previous.split('/').pop()
    await Attachment.deleteOne({ _id: id, owner: req.user.id, directory: 'profile' }).catch(console.error)
  }
  res.status(201).json({ url })
})

router.get('/profile/:id', async (req, res) => {
  const photo = await Attachment.findOne({ _id: req.params.id, directory: 'profile' }).select('+data')
  if (!photo) return res.sendStatus(404)
  res.set('X-Content-Type-Options', 'nosniff').type(photo.contentType).send(photo.data)
})

router.post('/:courseId', auth, courseMember, async (req, res) => {
  const { directory } = req.body
  if (!['modules', 'assessments', 'submissions'].includes(directory)) {
    return res.status(400).json({ error: 'Invalid attachment category.' })
  }
  if (directory !== 'submissions' && !req.canManageCourse ||
      directory === 'submissions' && (req.canManageCourse || req.course.status === 'archived')) {
    return res.status(403).json({ error: 'You cannot upload this attachment.' })
  }
  const file = req.files?.file
  if (!file || Array.isArray(file) || !file.size || file.truncated) {
    return res.status(400).json({ error: 'Choose a non-empty file up to 10 MB.' })
  }
  const name = safeName(file.name)
  const isPdf = file.data.subarray(0, 5).toString() === '%PDF-'
  const attachment = await Attachment.create({
    course: req.course.id, owner: req.user.id, directory, name,
    contentType: isPdf ? 'application/pdf' : 'application/octet-stream', data: file.data
  })
  return res.status(201).json({
    name, url: '/attachments/' + req.course.id + '/' + attachment.id + '/' + encodeURIComponent(name)
  })
})

router.get('/:courseId/:id/:name', auth, courseMember, async (req, res) => {
  const file = await Attachment.findOne({ _id: req.params.id, course: req.course.id }).select('+data')
  if (!file) return res.sendStatus(404)
  if (file.directory === 'submissions' && !req.canManageCourse && !file.owner.equals(req.user._id)) {
    return res.sendStatus(403)
  }
  res.set('X-Content-Type-Options', 'nosniff').type(file.contentType).attachment(file.name)
  res.type(file.contentType).send(file.data)
})

router.delete('/:courseId/:id/:name', auth, courseMember, async (req, res) => {
  const filter = { _id: req.params.id, course: req.course.id }
  if (!req.canManageCourse) filter.owner = req.user.id
  const file = await Attachment.findOne(filter)
  if (file?.directory === 'submissions' && await Submission.exists({
    course: req.course.id,
    'files.url': '/attachments/' + req.course.id + '/' + file.id + '/' + encodeURIComponent(file.name)
  })) {
    return res.status(409).json({ error: 'This file is part of a saved submission.' })
  }
  await Attachment.deleteOne(filter)
  res.sendStatus(204)
})

module.exports = router
