const express = require('express')
const auth = require('../middleware/auth')
const { courseMember } = require('../middleware/courseAccess')
const lectureRouter = express.Router({ mergeParams: true })

const {
  getAllVideos
} = require('../controller/lectureController/lectureController')

const {
  getAllComments,
  createComment,
  deleteComment
} = require('../controller/lectureController/lectureCommentController')

lectureRouter.get('/', auth, courseMember, getAllVideos)

lectureRouter.get('/:moduleItemId/comments', auth, courseMember, getAllComments)
lectureRouter.post('/:moduleItemId/comments', auth, courseMember, createComment)
lectureRouter.delete('/:moduleItemId/comments/:commentId', auth, courseMember, deleteComment)

module.exports = lectureRouter
