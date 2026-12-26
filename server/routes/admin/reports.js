const express = require('express');
const db = require('../../db');
const { wrap } = require('../../lib/http');

const router = express.Router();

router.get('/reports', wrap(async (req, res) => {
  const [[summary]] = await db.query(
    `SELECT COUNT(*) AS bookings,COALESCE(SUM(total_price),0) AS sales
     FROM bookings WHERE status != 'cancelled'`
  );
  const [companies] = await db.query(
    `SELECT c.name,COUNT(b.id) AS bookings,COALESCE(SUM(b.total_price),0) AS sales
     FROM bus_companies c LEFT JOIN trips t ON t.company_id=c.id
     LEFT JOIN bookings b ON b.trip_id=t.id AND b.status != 'cancelled'
     GROUP BY c.id,c.name ORDER BY sales DESC`
  );
  res.json({ summary, companies });
}));

module.exports = router;
