const jwt = require('jsonwebtoken');
const config = require('../config');
const { mustChangePassword } = require('../utils/memberPassword');

const optionalAuthMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return next();
    }

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return next();
    }

    const token = parts[1];
    const decoded = jwt.verify(token, config.JWT_SECRET);

    if (decoded.role === 'user') {
      if (await mustChangePassword(decoded.id)) return next(); // anonymous until the password is changed
      req.user = {
        id: decoded.id,
        username: decoded.username,
        role: 'user'
      };
    } else {
      const resolvedRole = decoded.username === 'admin' ? 'scorer' : (decoded.role || 'admin');
      req.admin = {
        id: decoded.id,
        username: decoded.username,
        role: resolvedRole
      };
      req.user = req.admin;
    }

  } catch (error) {
    // If token is invalid, just proceed as anonymous
  }
  next();
};

module.exports = optionalAuthMiddleware;
