db.createUser({
  user: 'cloudlearn',
  pwd: process.env.MONGO_APP_PASSWORD,
  roles: [{ role: 'readWrite', db: 'cloudlearn' }]
})
