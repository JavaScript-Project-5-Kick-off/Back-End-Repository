const express = require('express');
const db = require('../db');
const { wrap } = require('../lib/http');

const router = express.Router();

router.post('/contact', wrap(async (req, res) => {
  const { name, email, message } = req.body || {};
  if (!name || !email || !message || !/^\S+@\S+\.\S+$/.test(email))
    return res.status(400).json({ error: 'Please fill in your name, a valid email and a message.' });
  await db.query(
    'INSERT INTO contact_messages (name,email,message) VALUES (?,?,?)',
    [String(name).slice(0, 100), String(email).slice(0, 120), String(message).slice(0, 2000)]
  );
  res.status(201).json({ ok: true });
}));

module.exports = router;
