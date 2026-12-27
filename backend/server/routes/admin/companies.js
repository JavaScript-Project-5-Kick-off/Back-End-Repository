const express = require('express');
const db = require('../../db');
const { wrap } = require('../../lib/http');

const router = express.Router();

router.get('/companies', wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT c.id,c.name,c.phone,u.name AS ownerName,u.email AS ownerEmail
     FROM bus_companies c LEFT JOIN users u ON u.id=c.owner_id ORDER BY c.name`
  );
  res.json(rows);
}));

router.post('/companies', wrap(async (req, res) => {
  const { name, phone = '', ownerId = null } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Company name is required.' });
  const [result] = await db.query(
    'INSERT INTO bus_companies (name,phone,owner_id) VALUES (?,?,?)',
    [String(name).trim().slice(0, 100), String(phone).trim().slice(0, 30), ownerId || null]
  );
  res.status(201).json({ id: result.insertId });
}));

router.put('/companies/:id', wrap(async (req, res) => {
  const [[company]] = await db.query('SELECT * FROM bus_companies WHERE id=?', [req.params.id]);
  if (!company) return res.status(404).json({ error: 'Company not found.' });
  await db.query(
    'UPDATE bus_companies SET name=?,phone=?,owner_id=? WHERE id=?',
    [
      String(req.body.name ?? company.name).trim().slice(0, 100),
      String(req.body.phone ?? company.phone ?? '').trim().slice(0, 30),
      req.body.ownerId ?? company.owner_id,
      req.params.id
    ]
  );
  res.json({ ok: true });
}));

router.delete('/companies/:id', wrap(async (req, res) => {
  const [[inUse]] = await db.query('SELECT COUNT(*) AS count FROM trips WHERE company_id=?', [req.params.id]);
  if (inUse.count > 0)
    return res.status(409).json({ error: 'Delete this company’s buses and schedules before deleting the company.' });
  await db.query('UPDATE users SET company_id=NULL WHERE company_id=?', [req.params.id]);
  await db.query('DELETE FROM bus_companies WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
