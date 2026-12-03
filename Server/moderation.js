const express = require('express')
const axios = require('axios')
const auth = require('../middleware/auth')

const router = express.Router()

router.post('/', auth, async (req, res) => {
  if (typeof req.body.text !== 'string') return res.status(400).json({ error: 'Text is required.' })
  if (!process.env.MODERATION_URL) return res.json({ allowed: true, checked: false })

  try {
    const { data } = await axios.post(process.env.MODERATION_URL, { body: req.body.text }, { timeout: 5000 })
    if (![0, 1, '0', '1'].includes(data)) throw new Error('Unexpected moderation result')
    res.json({ allowed: Number(data) !== 1, checked: true })
  } catch {
    res.status(503).json({ error: 'The text moderation service is unavailable.' })
  }
})

module.exports = router
