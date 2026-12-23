const jwt = require('jsonwebtoken');
const User = require('../../lib/models/user');

// Only route fixtures issue signed IDs. The live app uses Better Auth cookies.
function fixtureSession(req) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return { status: 401, error: 'Authentication required' };
  try {
    const { id } = jwt.verify(token, process.env.JWT_SECRET);
    const user = User.findById(id);
    if (!user) return { status: 401, error: 'User not found' };
    if (user.disabled) return { status: 403, error: 'Account is disabled', code: 'ACCOUNT_DISABLED' };
    return { user: { id, username: user.username, role: user.role } };
  } catch {
    return { status: 401, error: 'Invalid or expired token' };
  }
}
module.exports = { fixtureSession };
