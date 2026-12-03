const mongoose = require('mongoose')

const cheatingBatchCountSchema = new mongoose.Schema(
    {
        student: {
			type: mongoose.Schema.ObjectId,
			ref: "user",
            required:true
        },
        counter:{
            type: Number,
            default:1
        },
        exam: { type: mongoose.Schema.ObjectId, ref: 'Assessment' }
    }
) ; 

cheatingBatchCountSchema.index({ student: 1, exam: 1 }, {
    unique: true,
    partialFilterExpression: { exam: { $exists: true } }
})


const CheatingBatchCount = mongoose.model("CheatingBatchCount" , cheatingBatchCountSchema) ; 

module.exports= CheatingBatchCount ; 
