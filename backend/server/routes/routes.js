const express = require('express');
const db = require('../db');
const { auth, requireRole } = require('../middleware/auth');
const { wrap } = require('../lib/http');

const router = express.Router();

router.get('/routes', wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.id,o.name AS origin,d.name AS destination,r.duration_minutes AS durationMinutes
     FROM routes r JOIN cities o ON o.id=r.origin_id JOIN cities d ON d.id=r.destination_id ORDER BY o.name,d.name`
  );
  res.json(rows);
}));

router.post('/routes', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const { originId, destinationId, durationMinutes } = req.body || {};
  if (!originId || !destinationId || Number(originId) === Number(destinationId))
    return res.status(400).json({ error: 'Choose two different cities.' });
  const [result] = await db.query(
    'INSERT INTO routes (origin_id,destination_id,duration_minutes) VALUES (?,?,?)',
    [originId, destinationId, Math.max(30, Number(durationMinutes) || 60)]
  );
  res.status(201).json({ id: result.insertId });
}));

router.put('/routes/:id', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const [[route]] = await db.query('SELECT * FROM routes WHERE id=?', [req.params.id]);
  if (!route) return res.status(404).json({ error: 'Route not found.' });
  const originId = req.body.originId ?? route.origin_id;
  const destinationId = req.body.destinationId ?? route.destination_id;
  if (Number(originId) === Number(destinationId)) return res.status(400).json({ error: 'Choose two different cities.' });
  await db.query(
    'UPDATE routes SET origin_id=?,destination_id=?,duration_minutes=? WHERE id=?',
    [originId, destinationId, Math.max(30, Number(req.body.durationMinutes ?? route.duration_minutes) || 30), req.params.id]
  );
  res.json({ ok: true });
}));

router.delete('/routes/:id', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const [[inUse]] = await db.query(
    'SELECT COUNT(*) AS count FROM trips t JOIN routes r ON r.origin_id=t.origin_id AND r.destination_id=t.destination_id WHERE r.id=?',
    [req.params.id]
  );
  if (inUse.count > 0) return res.status(409).json({ error: 'Delete schedules using this route before deleting the route.' });
  await db.query('DELETE FROM schedules WHERE route_id=?', [req.params.id]);
  await db.query('DELETE FROM routes WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
