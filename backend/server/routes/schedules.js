const express = require('express');
const db = require('../db');
const { auth, optionalAuth, requireRole } = require('../middleware/auth');
const { wrap } = require('../lib/http');

const router = express.Router();

router.post('/schedules', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const { busId, routeId, departAt, price } = req.body || {};
  if (!busId || !routeId || !departAt) return res.status(400).json({ error: 'Bus, route and departure time are required.' });
  const [[bus]] = await db.query(
    'SELECT b.*,c.id AS companyId FROM buses b JOIN bus_companies c ON c.id=b.company_id WHERE b.id=?',
    [busId]
  );
  if (!bus) return res.status(404).json({ error: 'Bus not found.' });
  if (req.user.role === 'company' && req.user.companyId !== bus.companyId)
    return res.status(403).json({ error: 'You can change only your own buses.' });
  const [[route]] = await db.query(
    `SELECT r.duration_minutes AS duration,o.name AS origin,d.name AS destination,
            r.origin_id AS originId,r.destination_id AS destinationId
     FROM routes r JOIN cities o ON o.id=r.origin_id JOIN cities d ON d.id=r.destination_id WHERE r.id=?`,
    [routeId]
  );
  if (!route) return res.status(404).json({ error: 'Route not found.' });
  const depart = new Date(String(departAt).replace(' ', 'T'));
  if (Number.isNaN(depart.getTime())) return res.status(400).json({ error: 'Invalid departure time.' });
  const arrive = new Date(depart.getTime() + Number(route.duration) * 60000);
  const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
  const [result] = await db.query(
    'INSERT INTO trips (company_id,bus_id,origin_id,destination_id,depart_at,arrive_at,price,bus_type,total_seats) VALUES (?,?,?,?,?,?,?,?,?)',
    [bus.companyId, busId, route.originId, route.destinationId, fmt(depart), fmt(arrive), Math.max(1, Number(price) || 1), bus.bus_type, bus.total_seats]
  );
  await db.query(
    'INSERT INTO schedules (company_id,bus_id,route_id,depart_at,arrive_at,price) VALUES (?,?,?,?,?,?)',
    [bus.companyId, busId, routeId, fmt(depart), fmt(arrive), Math.max(1, Number(price) || 1)]
  );
  res.status(201).json({ id: result.insertId });
}));

router.get('/schedules', optionalAuth, wrap(async (req, res) => {
  let sql = `SELECT t.id,t.depart_at AS departAt,t.arrive_at AS arriveAt,t.price,t.bus_type AS busType,
                    o.name AS origin,d.name AS destination,b.name AS busName,c.name AS company
             FROM trips t JOIN buses b ON b.id=t.bus_id JOIN bus_companies c ON c.id=t.company_id
             JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id`;
  const params = [];
  if (req.user?.role === 'company') {
    sql += ' WHERE t.company_id=?';
    params.push(req.user.companyId);
  }
  sql += ' ORDER BY t.depart_at DESC';
  const [rows] = await db.query(sql, params);
  res.json(rows);
}));

router.delete('/schedules/:id', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const [[trip]] = await db.query('SELECT company_id FROM trips WHERE id=?', [req.params.id]);
  if (!trip) return res.status(404).json({ error: 'Schedule not found.' });
  if (req.user.role === 'company' && req.user.companyId !== trip.company_id)
    return res.status(403).json({ error: 'You can delete only your own schedules.' });
  await db.query(
    'DELETE FROM schedules WHERE depart_at=(SELECT depart_at FROM trips WHERE id=?) AND bus_id=(SELECT bus_id FROM trips WHERE id=?)',
    [req.params.id, req.params.id]
  );
  await db.query('DELETE FROM trips WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}));

router.put('/schedules/:id', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  const [[trip]] = await db.query('SELECT * FROM trips WHERE id=?', [req.params.id]);
  if (!trip) return res.status(404).json({ error: 'Schedule not found.' });
  if (req.user.role === 'company' && req.user.companyId !== trip.company_id)
    return res.status(403).json({ error: 'You can edit only your own schedules.' });
  const departAt = req.body.departAt ?? trip.depart_at;
  const price = req.body.price ?? trip.price;
  const depart = new Date(String(departAt).replace(' ', 'T'));
  if (Number.isNaN(depart.getTime())) return res.status(400).json({ error: 'Invalid departure time.' });
  const [[route]] = await db.query(
    'SELECT duration_minutes FROM routes WHERE origin_id=? AND destination_id=? LIMIT 1',
    [trip.origin_id, trip.destination_id]
  );
  const arrive = new Date(depart.getTime() + Number(route?.duration_minutes || 60) * 60000);
  const fmt = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
  await db.query(
    'UPDATE trips SET depart_at=?,arrive_at=?,price=? WHERE id=?',
    [fmt(depart), fmt(arrive), Math.max(1, Number(price) || 1), req.params.id]
  );
  await db.query(
    'UPDATE schedules SET depart_at=?,arrive_at=?,price=? WHERE depart_at=? AND bus_id=?',
    [fmt(depart), fmt(arrive), Math.max(1, Number(price) || 1), trip.depart_at, trip.bus_id]
  );
  res.json({ ok: true });
}));

module.exports = router;
