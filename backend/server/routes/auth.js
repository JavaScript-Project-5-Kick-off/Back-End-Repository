const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const { auth, createSession } = require('../middleware/auth');
const { wrap } = require('../lib/http');

const router = express.Router();

const hashPassword = password => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
};

const verifyPassword = (password, stored) => {
  const [salt, expected] = String(stored).split(':');
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
};

router.post('/register', wrap(async (req, res) => {
  const { name, email, password } = req.body || {};
  const role = 'customer';
  if (!name || !email || !password || password.length < 6)
    return res.status(400).json({ error: 'Enter your name, a valid email and a password of at least 6 characters.' });
  if (!['customer', 'company', 'admin'].includes(role))
    return res.status(400).json({ error: 'Invalid role.' });
  const normalizedEmail = String(email).trim().toLowerCase();
  const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
  if (existing.length) return res.status(409).json({ error: 'An account already uses this email.' });
  const normalizedName = String(name).trim();
  const [result] = await db.query(
    'INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
    [normalizedName.slice(0, 100), normalizedEmail.slice(0, 120), hashPassword(password), role]
  );
  const user = { id: result.insertId, name: normalizedName, email: normalizedEmail, role, companyId: null };
  const token = createSession(user);
  res.status(201).json({ token, user });
}));

router.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const [rows] = await db.query(
    'SELECT id,name,email,password_hash,role,company_id AS companyId FROM users WHERE email = ?',
    [String(email || '').trim().toLowerCase()]
  );
  if (!rows.length || !verifyPassword(password || '', rows[0].password_hash))
    return res.status(401).json({ error: 'Incorrect email or password.' });
  const user = {
    id: rows[0].id,
    name: rows[0].name,
    email: rows[0].email,
    role: rows[0].role,
    companyId: rows[0].companyId
  };
  const token = createSession(user);
  res.json({ token, user });
}));

router.get('/me', auth, (req, res) => res.json({ user: req.user }));

module.exports = router;
