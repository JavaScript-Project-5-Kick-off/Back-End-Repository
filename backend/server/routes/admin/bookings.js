const express = require('express');
const db = require('../../db');
const { wrap } = require('../../lib/http');

const router = express.Router();

router.get('/bookings', wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT b.id,b.code,b.passenger_name AS passenger,b.phone,b.email,b.status,b.total_price AS totalPrice,
            b.trip_id AS tripId,t.depart_at AS departAt,o.name AS origin,d.name AS destination
     FROM bookings b JOIN trips t ON t.id=b.trip_id
     JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id
     ORDER BY b.created_at DESC`
  );
  res.json(rows);
}));

router.put('/bookings/:id', wrap(async (req, res) => {
  const [[booking]] = await db.query('SELECT * FROM bookings WHERE id=?', [req.params.id]);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (req.body.status && !['pending', 'confirmed', 'cancelled'].includes(req.body.status))
    return res.status(400).json({ error: 'Invalid booking status.' });
  await db.query(
    'UPDATE bookings SET passenger_name=?,phone=?,email=?,status=? WHERE id=?',
    [
      String(req.body.passengerName ?? booking.passenger_name).trim().slice(0, 100),
      String(req.body.phone ?? booking.phone).trim().slice(0, 30),
      req.body.email ?? booking.email,
      req.body.status ?? booking.status,
      req.params.id
    ]
  );
  res.json({ ok: true });
}));

router.delete('/bookings/:id', wrap(async (req, res) => {
  await db.query('DELETE FROM payments WHERE booking_id=?', [req.params.id]);
  await db.query('DELETE FROM bookings WHERE id=?', [req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
