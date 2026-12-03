const jwt = require('jsonwebtoken')
const User = require('../models/user')

module.exports = async (req, res, next) => {
  try {
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
    if (!token) return res.status(401).json({ error: 'Please authenticate.' })
    const { _id, version = 0 } = jwt.verify(token, process.env.SECRET_KEY)
    const user = await User.findOne({
      _id,
      isActive: { $ne: false },
      invalidatedTokens: { $ne: token }
    })
    if (!user || version !== user.authVersion) {
      return res.status(401).json({ error: 'Please authenticate.' })
    }
    req.token = token
    req.user = user
    next()
  } catch {
    res.status(401).json({ error: 'Please authenticate.' })
  }
}
