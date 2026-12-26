const express = require('express');
const db = require('../db');
const { auth, optionalAuth, requireRole } = require('../middleware/auth');
const { wrap } = require('../lib/http');

const router = express.Router();

router.get('/buses', optionalAuth, wrap(async (req, res) => {
  let sql = `SELECT b.id,b.name,b.plate_number AS plateNumber,b.bus_type AS busType,b.total_seats AS totalSeats,
                    c.name AS company,b.company_id AS companyId
             FROM buses b JOIN bus_companies c ON c.id=b.company_id`;
  const params = [];
  if (req.user?.role === 'company') {
    sql += ' WHERE b.company_id=?';
    params.push(req.user.companyId);
  }
  sql += ' ORDER BY b.name';
  const [rows] = await db.query(sql, params);
  res.json(rows);
}));

router.post('/buses', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const { name, plateNumber, busType = 'Standard', totalSeats = 32 } = req.body || {};
  if (!name || !plateNumber) return res.status(400).json({ error: 'Bus name and plate number are required.' });
  if (!req.user.companyId && req.user.role === 'company') return res.status(403).json({ error: 'No bus company is linked to this account.' });
  const companyId = req.user.role === 'admin' ? req.body.companyId : req.user.companyId;
  if (!companyId) return res.status(400).json({ error: 'Choose a bus company.' });
  const [result] = await db.query(
    'INSERT INTO buses (company_id,name,plate_number,bus_type,total_seats) VALUES (?,?,?,?,?)',
    [companyId, String(name).trim().slice(0, 100), String(plateNumber).trim().slice(0, 30), String(busType).trim().slice(0, 40), Math.min(60, Math.max(10, Number(totalSeats) || 32))]
  );
  res.status(201).json({ id: result.insertId });
}));

router.put('/buses/:id', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const [[bus]] = await db.query('SELECT * FROM buses WHERE id=?', [req.params.id]);
  if (!bus) return res.status(404).json({ error: 'Bus not found.' });
  if (req.user.role === 'company' && req.user.companyId !== bus.company_id)
    return res.status(403).json({ error: 'You can update only your own buses.' });
  const name = req.body.name ?? bus.name;
  const plateNumber = req.body.plateNumber ?? bus.plate_number;
  const busType = req.body.busType ?? bus.bus_type;
  const totalSeats = req.body.totalSeats ?? bus.total_seats;
  await db.query(
    'UPDATE buses SET name=?,plate_number=?,bus_type=?,total_seats=? WHERE id=?',
    [String(name).trim().slice(0, 100), String(plateNumber).trim().slice(0, 30), String(busType).trim().slice(0, 40), Math.min(60, Math.max(10, Number(totalSeats) || 32)), req.params.id]
  );
  res.json({ ok: true });
}));

router.delete('/buses/:id', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const [[bus]] = await db.query('SELECT * FROM buses WHERE id=?', [req.params.id]);
  if (!bus) return res.status(404).json({ error: 'Bus not found.' });
  if (req.user.role === 'company' && req.user.companyId !== bus.company_id)
    return res.status(403).json({ error: 'You can delete only your own buses.' });
  const [[inUse]] = await db.query('SELECT COUNT(*) AS count FROM trips WHERE bus_id=?', [req.params.id]);
  if (inUse.count > 0) return res.status(409).json({ error: 'Delete this bus’s schedules before deleting the bus.' });
  await db.query('DELETE FROM buses WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
