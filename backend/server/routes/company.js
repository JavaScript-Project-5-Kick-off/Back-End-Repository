const express = require('express');
const db = require('../db');
const { auth, requireRole } = require('../middleware/auth');
const { wrap } = require('../lib/http');

const router = express.Router();

router.get('/company/bookings', auth, requireRole('company', 'admin'), wrap(async (req, res) => {
  let sql = `SELECT b.code,b.passenger_name AS passenger,b.phone,b.status,b.total_price AS totalPrice,
                    b.created_at AS createdAt,
                    (SELECT GROUP_CONCAT(bs.seat_no ORDER BY bs.seat_no SEPARATOR ', ')
                     FROM booking_seats bs WHERE bs.booking_id=b.id) AS seats,
                    t.depart_at AS departAt,o.name AS origin,d.name AS destination
             FROM bookings b JOIN trips t ON t.id=b.trip_id
             JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id`;
  const params = [];
  if (req.user.role === 'company') {
    sql += ' WHERE t.company_id=?';
    params.push(req.user.companyId);
  }
  sql += ' ORDER BY b.created_at DESC';
  const [rows] = await db.query(sql, params);
  res.json(rows);
}));

module.exports = router;
