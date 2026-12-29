// api/middleware/errors.js
// Express 5 forwards errors thrown in async routes here, so routes do not need
// their own try/catch. Every error leaves the API as { message }.

// Throw this for an error whose message is safe to show to the user.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const notFound = (req, res) => res.status(404).json({ message: 'Not found' });

function describe(err) {
  if (err instanceof HttpError) return [err.status, err.message];
  if (err.name === 'MulterError') {
    return [400, err.code === 'LIMIT_FILE_SIZE' ? 'The image is too large (4 MB maximum).' : 'Upload failed.'];
  }
  if (err.name === 'ValidationError' || err.name === 'CastError') return [400, 'Some of the details are not valid.'];
  if (err.code === 11000) return [409, 'That already exists.'];
  if (err.type === 'entity.too.large') return [413, 'The request is too large.'];
  if (err.type === 'entity.parse.failed') return [400, 'The request is not valid JSON.'];
  return [500, 'Something went wrong on the server. Please try again.'];
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const [status, message] = describe(err);
  if (status >= 500) console.error(`${req.method} ${req.path}`, err instanceof HttpError ? err.message : err);
  res.status(status).json({ message });
}

module.exports = { HttpError, notFound, errorHandler };
