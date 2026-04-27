const jwt = require('jsonwebtoken');

const JWT_SECRET = 'supersecretkey_for_missing_person_system';

// Middleware to verify if the user/admin is logged in
function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded; // will contain id, role ('user' or 'admin')
    next();
  } catch (error) {
    res.status(401).json({ message: 'Invalid token.' });
  }
}

// Middleware specifically for Admin routes
function verifyAdmin(req, res, next) {
  verifyToken(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied. Admins only.' });
    }
    next();
  });
}

module.exports = { verifyToken, verifyAdmin, JWT_SECRET };
