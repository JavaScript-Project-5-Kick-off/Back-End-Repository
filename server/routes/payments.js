const express = require('express');
const db = require('../db');
const { wrap } = require('../lib/http');

const router = express.Router();

router.post('/payments', wrap(async (req, res) => {
  const { bookingCode } = req.body || {};
  if (!bookingCode) return res.status(400).json({ error: 'Booking code is required.' });
  const [[booking]] = await db.query(
    'SELECT id,total_price FROM bookings WHERE code=?',
    [String(bookingCode).toUpperCase()]
  );
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  await db.query(
    'UPDATE payments SET status=\'paid\',paid_at=NOW(),method=\'simulated\' WHERE booking_id=?',
    [booking.id]
  );
  await db.query("UPDATE bookings SET status='confirmed' WHERE id=?", [booking.id]);
  res.json({ ok: true, status: 'paid', amount: Number(booking.total_price), method: 'simulated' });
}));

module.exports = router;
