const crypto = require('crypto');

const SESSION_DURATION_SECONDS = 7 * 24 * 60 * 60;
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

if (!process.env.SESSION_SECRET) {
  console.warn('SESSION_SECRET is not set; sessions will reset when the API restarts.');
}

const sign = payload => crypto
  .createHmac('sha256', sessionSecret)
  .update(payload)
  .digest('base64url');

const getUserFromToken = token => {
  const parts = token.split('.');
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) {
    return null;
  }

  const [encodedPayload, signature] = parts;
  const expectedSignature = Buffer.from(sign(encodedPayload), 'base64url');
  const actualSignature = Buffer.from(signature, 'base64url');
  if (actualSignature.length !== expectedSignature.length ||
      !crypto.timingSafeEqual(actualSignature, expectedSignature)) {
    return null;
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      !Number.isFinite(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }

  const { exp, ...user } = payload;
  return user;
};

const auth = (req, res, next) => {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const user = getUserFromToken(token);
  if (!user) return res.status(401).json({ error: 'Please log in.' });
  req.user = user;
  next();
};

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have access to this page.' });
  next();
};

const optionalAuth = (req, res, next) => {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  req.user = getUserFromToken(token);
  next();
};

function createSession(user) {
  const payload = Buffer.from(JSON.stringify({
    ...user,
    exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS
  })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

module.exports = { auth, requireRole, optionalAuth, createSession };
