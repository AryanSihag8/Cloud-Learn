const mongoose = require('mongoose')

const attachmentSchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', index: true },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  directory: { type: String, enum: ['modules', 'assessments', 'submissions', 'profile'], required: true },
  name: { type: String, required: true },
  contentType: { type: String, required: true },
  data: { type: Buffer, required: true, select: false }
}, { timestamps: true })

module.exports = mongoose.model('Attachment', attachmentSchema)
