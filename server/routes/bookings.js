const express = require('express');
const db = require('../db');
const { auth, optionalAuth } = require('../middleware/auth');
const { wrap } = require('../lib/http');
const { makeCode } = require('../lib/trips');

const router = express.Router();

async function loadBooking(code) {
  const [rows] = await db.query(
    `SELECT b.code,b.passenger_name AS name,b.phone,b.status,b.total_price AS totalPrice,b.trip_id AS tripId,
            o.name AS \`from\`,d.name AS \`to\`,t.depart_at AS departAt,t.arrive_at AS arriveAt,t.bus_type AS busType
     FROM bookings b JOIN trips t ON t.id=b.trip_id
     JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id
     WHERE b.code=?`,
    [code]
  );
  if (!rows.length) return null;
  const [seats] = await db.query(
    'SELECT seat_no FROM booking_seats s JOIN bookings b ON b.id=s.booking_id WHERE b.code=? ORDER BY seat_no',
    [code]
  );
  return { ...rows[0], seats: seats.map(seat => seat.seat_no) };
}

router.post('/bookings', optionalAuth, wrap(async (req, res) => {
  const { tripId, seats, name, phone, email } = req.body || {};
  if (!tripId || !Array.isArray(seats) || !seats.length || seats.length > 6)
    return res.status(400).json({ error: 'Choose between 1 and 6 seats.' });
  if (!name || !String(name).trim() || !phone || !/^[0-9+\s-]{7,20}$/.test(phone))
    return res.status(400).json({ error: 'Please enter your name and a valid phone number.' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[trip]] = await conn.query('SELECT * FROM trips WHERE id = ? AND depart_at > NOW() FOR UPDATE', [tripId]);
    if (!trip) {
      await conn.rollback();
      return res.status(404).json({ error: 'This trip is not available.' });
    }
    const clean = [...new Set(seats.map(Number))];
    if (clean.some(seat => !Number.isInteger(seat) || seat < 1 || seat > trip.total_seats)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Invalid seat number.' });
    }
    const code = makeCode();
    const total = (Number(trip.price) * clean.length).toFixed(2);
    const [booking] = await conn.query(
      'INSERT INTO bookings (code,trip_id,user_id,passenger_name,phone,email,total_price) VALUES (?,?,?,?,?,?,?)',
      [code, tripId, req.user?.id || null, String(name).trim().slice(0, 100), phone, email || null, total]
    );
    try {
      for (const seat of clean) {
        await conn.query(
          'INSERT INTO booking_seats (booking_id,trip_id,seat_no) VALUES (?,?,?)',
          [booking.insertId, tripId, seat]
        );
      }
    } catch (error) {
      await conn.rollback();
      if (error.code === 'ER_DUP_ENTRY')
        return res.status(409).json({ error: 'Sorry, one of those seats was just taken. Please choose again.' });
      throw error;
    }
    await conn.query(
      'INSERT INTO payments (booking_id,amount,method,status,paid_at) VALUES (?,?,?,\'paid\',NOW())',
      [booking.insertId, total, 'simulated']
    );
    await conn.commit();
    res.status(201).json({ code, seats: clean, totalPrice: Number(total) });
  } catch (error) {
    try {
      await conn.rollback();
    } catch (_) {}
    throw error;
  } finally {
    conn.release();
  }
}));

router.get('/bookings/my', auth, wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT b.code,b.status,b.total_price AS totalPrice,b.trip_id AS tripId,
            o.name AS \`from\`,d.name AS \`to\`,t.depart_at AS departAt,t.arrive_at AS arriveAt,t.bus_type AS busType
     FROM bookings b JOIN trips t ON t.id=b.trip_id
     JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id
     WHERE b.user_id=? ORDER BY t.depart_at DESC`,
    [req.user.id]
  );
  for (const booking of rows) {
    const [seats] = await db.query(
      'SELECT seat_no FROM booking_seats s JOIN bookings bb ON bb.id=s.booking_id WHERE bb.code=? ORDER BY seat_no',
      [booking.code]
    );
    booking.seats = seats.map(row => row.seat_no);
  }
  res.json(rows);
}));

router.get('/bookings/:code', wrap(async (req, res) => {
  const booking = await loadBooking(req.params.code.toUpperCase());
  if (!booking) return res.status(404).json({ error: 'No booking found with that code.' });
  res.json(booking);
}));

// Cancellation is allowed more than 24 hours before departure; cancelled seats are released.
router.post('/bookings/:code/cancel', wrap(async (req, res) => {
  const code = req.params.code.toUpperCase();
  const booking = await loadBooking(code);
  if (!booking) return res.status(404).json({ error: 'No booking found with that code.' });
  if (booking.status === 'cancelled') return res.status(400).json({ error: 'This booking is already cancelled.' });
  if (new Date(booking.departAt.replace(' ', 'T')).getTime() - Date.now() < 24 * 3600 * 1000)
    return res.status(400).json({ error: 'Bookings can only be cancelled more than 24 hours before departure.' });
  await db.query('DELETE s FROM booking_seats s JOIN bookings b ON b.id=s.booking_id WHERE b.code=?', [code]);
  await db.query("UPDATE bookings SET status='cancelled' WHERE code=?", [code]);
  await db.query(
    `UPDATE payments p JOIN bookings b ON b.id=p.booking_id
     SET p.status='refunded' WHERE b.code=?`,
    [code]
  );
  res.json({ ...booking, status: 'cancelled', seats: [] });
}));

module.exports = router;
