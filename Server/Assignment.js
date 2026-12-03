const express = require('express') ; 
const auth = require('../middleware/auth')
const { courseMember, courseStaff } = require('../middleware/courseAccess')
const router = new express.Router()
const {createAssignment ,getAllAssignment,getAssignment,showAssignment,editStatusForAssignment,editDateForAssignment ,deleteAssignment} = require('../controller/assignmentController/assignmentController') ; 

router.post('/:courseId/CreateAssignment',auth,courseMember, courseStaff, createAssignment) ; 
router.get('/:courseId/gettingAllAssignment' , auth , courseMember, getAllAssignment) ; 
router.get('/:courseId/getAssignment/:assigmentId', auth , courseMember, getAssignment) ; 
router.patch('/:courseId/editStatus/:assigmentId' , auth , courseMember, courseStaff, editStatusForAssignment);
router.patch('/:courseId/showAssignment/:assigmentId' , auth , courseMember, courseStaff, showAssignment);
router.patch('/:courseId/editDate/:assigmentId' , auth , courseMember, courseStaff, editDateForAssignment);
router.delete('/:courseId/deleteAssignment/:assigmentId' , auth , courseMember, courseStaff, deleteAssignment) ;

module.exports = router

