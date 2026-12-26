const express = require('express');
const db = require('../../db');
const { wrap } = require('../../lib/http');

const router = express.Router();

router.get('/users', wrap(async (req, res) => {
  const [rows] = await db.query(
    'SELECT id,name,email,role,company_id AS companyId,created_at AS createdAt FROM users ORDER BY created_at DESC'
  );
  res.json(rows);
}));

router.put('/users/:id', wrap(async (req, res) => {
  const [[user]] = await db.query('SELECT * FROM users WHERE id=?', [req.params.id]);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (Number(req.params.id) === req.user.id && req.body.role && req.body.role !== user.role)
    return res.status(400).json({ error: 'You cannot change your own admin role.' });
  if (req.body.role && !['customer', 'company', 'admin'].includes(req.body.role))
    return res.status(400).json({ error: 'Invalid role.' });
  await db.query(
    'UPDATE users SET name=?,email=?,role=?,company_id=? WHERE id=?',
    [
      String(req.body.name ?? user.name).trim().slice(0, 100),
      String(req.body.email ?? user.email).trim().toLowerCase().slice(0, 120),
      req.body.role ?? user.role,
      req.body.companyId ?? user.company_id,
      req.params.id
    ]
  );
  res.json({ ok: true });
}));

router.delete('/users/:id', wrap(async (req, res) => {
  if (Number(req.params.id) === req.user.id)
    return res.status(400).json({ error: 'You cannot delete the currently logged-in admin.' });
  await db.query('UPDATE bookings SET user_id=NULL WHERE user_id=?', [req.params.id]);
  await db.query('DELETE FROM users WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
