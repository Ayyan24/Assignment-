const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Verifies JWT from `Authorization: Bearer <token>` header or `token` HTTP-only cookie.
 * Attaches the authenticated user document (without password) to `req.user`.
 */
const protect = asyncHandler(async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }

  if (!token) {
    return next(new ApiError(401, 'Not authorized. Please provide a valid Bearer token or login cookie.'));
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return next(new ApiError(401, 'Not authorized. Token is invalid or expired.'));
  }

  const user = await User.findById(decoded.id).select('-password');
  if (!user) {
    return next(new ApiError(401, 'Not authorized. User belonging to this token no longer exists.'));
  }

  req.user = user;
  next();
});

/**
 * Role-based access control middleware (e.g., authorize('admin')).
 * Must be placed after `protect`.
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Not authorized. Authentication required.'));
    }

    if (!roles.includes(req.user.role)) {
      return next(
        new ApiError(403, `Forbidden. Role '${req.user.role}' is not permitted to access this resource.`)
      );
    }

    next();
  };
};

module.exports = { protect, authorize };
