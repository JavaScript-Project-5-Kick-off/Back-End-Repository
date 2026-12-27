const TRIP_SQL = `
  SELECT t.id, o.name AS \`from\`, d.name AS \`to\`, t.depart_at AS departAt, t.arrive_at AS arriveAt,
         t.price, t.bus_type AS busType, t.total_seats AS totalSeats,c.name AS company,
         t.total_seats - (SELECT COUNT(*) FROM booking_seats s WHERE s.trip_id = t.id) AS availableSeats
  FROM trips t
  JOIN cities o ON o.id = t.origin_id
  JOIN cities d ON d.id = t.destination_id
  LEFT JOIN bus_companies c ON c.id = t.company_id`;

const makeCode = () => 'BSN-' + require('crypto').randomBytes(3).toString('hex').toUpperCase();

module.exports = { TRIP_SQL, makeCode };
