const jwt = require('jsonwebtoken');

const authMiddleware = (roles = []) => {
  // roles param can be a single role string (e.g., 'admin') or an array of roles
  if (typeof roles === 'string') {
    roles = [roles];
  }
  return (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) {
      return res.status(401).json({ error: 'No token provided' });
    }
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
      if (err) {
        return res.status(403).json({ error: 'Invalid or expired token' });
      }
      req.user = user;
      if (roles.length && !roles.includes(user.role)) {
        return res.status(403).json({ error: 'Access denied: insufficient role' });
      }
      next();
    });
  };
};

module.exports = authMiddleware; 