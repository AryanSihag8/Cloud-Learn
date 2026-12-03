const getFileType = (url) => {
  const index = url.lastIndexOf('.')
  return url.slice(index + 1).toLowerCase()
}

module.exports = { getFileType }
