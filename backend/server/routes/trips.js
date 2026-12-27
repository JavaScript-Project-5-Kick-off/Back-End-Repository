const express = require('express');
const db = require('../db');
const { wrap } = require('../lib/http');
const { TRIP_SQL } = require('../lib/trips');

const router = express.Router();

router.get('/cities', wrap(async (req, res) => {
  const [rows] = await db.query('SELECT name FROM cities ORDER BY name');
  res.json(rows.map(row => row.name));
}));

// GET /api/trips?from=Phnom Penh&to=Siem Reap&date=2026-12-25&passengers=2
router.get('/trips', wrap(async (req, res) => {
  const { from, to, date, passengers } = req.query;
  const where = ['t.depart_at > NOW()'];
  const params = [];
  if (from) {
    where.push('o.name = ?');
    params.push(from);
  }
  if (to) {
    where.push('d.name = ?');
    params.push(to);
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    where.push('DATE(t.depart_at) = ?');
    params.push(date);
  }
  const need = Math.max(1, parseInt(passengers, 10) || 1);
  const [rows] = await db.query(
    `${TRIP_SQL} WHERE ${where.join(' AND ')} HAVING availableSeats >= ? ORDER BY t.depart_at LIMIT 60`,
    [...params, need]
  );
  res.json(rows);
}));

router.get('/trips/:id/seats', wrap(async (req, res) => {
  const [trips] = await db.query(`${TRIP_SQL} WHERE t.id = ?`, [req.params.id]);
  if (!trips.length) return res.status(404).json({ error: 'Trip not found.' });
  const [taken] = await db.query(
    'SELECT seat_no FROM booking_seats WHERE trip_id = ? ORDER BY seat_no',
    [req.params.id]
  );
  res.json({ trip: trips[0], taken: taken.map(row => row.seat_no) });
}));

module.exports = router;
