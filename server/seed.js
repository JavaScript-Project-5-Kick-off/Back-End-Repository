// Creates the database from schema.sql and fills it with SAMPLE trips for the next 14 days.
// Run once:  npm run setup
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

const CITIES = ['Phnom Penh', 'Siem Reap', 'Battambang', 'Sihanoukville', 'Kampot', 'Kampong Cham'];

// [from, to, departure hours, travel minutes, price USD, bus type]
const ROUTES = [
  ['Phnom Penh', 'Siem Reap', ['07:00', '13:00', '22:30'], 360, 12, 'VIP Sleeper'],
  ['Siem Reap', 'Phnom Penh', ['07:30', '13:30', '22:00'], 360, 12, 'VIP Sleeper'],
  ['Phnom Penh', 'Battambang', ['07:30', '14:00'], 300, 10, 'Standard'],
  ['Battambang', 'Phnom Penh', ['08:00', '14:30'], 300, 10, 'Standard'],
  ['Phnom Penh', 'Sihanoukville', ['07:00', '12:00', '16:00'], 240, 9, 'Express'],
  ['Sihanoukville', 'Phnom Penh', ['07:30', '12:30', '16:30'], 240, 9, 'Express'],
  ['Phnom Penh', 'Kampot', ['08:00', '14:00'], 180, 7, 'Standard'],
  ['Kampot', 'Phnom Penh', ['08:30', '14:30'], 180, 7, 'Standard'],
  ['Phnom Penh', 'Kampong Cham', ['07:00', '11:00', '15:00'], 150, 5, 'Standard'],
  ['Kampong Cham', 'Phnom Penh', ['07:30', '11:30', '15:30'], 150, 5, 'Standard']
];

const pad = n => String(n).padStart(2, '0');
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
const hashPassword = password => {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password,salt,64).toString('hex')}`;
};

(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });
  await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  await conn.query('USE ' + (process.env.DB_NAME || 'bosona'));

  const ids = {};
  for (const c of CITIES) {
    const [r] = await conn.query('INSERT INTO cities (name) VALUES (?)', [c]);
    ids[c] = r.insertId;
  }

  for (const [from,to,,mins] of ROUTES) {
    await conn.query(
      'INSERT INTO routes (origin_id,destination_id,duration_minutes) VALUES (?,?,?)',
      [ids[from],ids[to],mins]
    );
  }

  const [company] = await conn.query(
    'INSERT INTO bus_companies (name,phone) VALUES (?,?)',
    ['BoSoNa Express','+855 12 345 678']
  );
  const [bus] = await conn.query(
    'INSERT INTO buses (company_id,name,plate_number,bus_type,total_seats) VALUES (?,?,?,?,?)',
    [company.insertId,'BoSoNa VIP 01','2B-1234','VIP Sleeper',32]
  );

  let count = 0;
  for (let day = 0; day < 14; day++) {
    for (const [from, to, times, mins, price, type] of ROUTES) {
      for (const t of times) {
        const [h, m] = t.split(':').map(Number);
        const dep = new Date();
        dep.setDate(dep.getDate() + day);
        dep.setHours(h, m, 0, 0);
        const arr = new Date(dep.getTime() + mins * 60000);
        await conn.query(
          'INSERT INTO trips (company_id,bus_id,origin_id,destination_id,depart_at,arrive_at,price,bus_type,total_seats) VALUES (?,?,?,?,?,?,?,?,32)',
          [company.insertId,bus.insertId,ids[from],ids[to],fmt(dep),fmt(arr),price,type]
        );
        count++;
      }
    }
  }
  await conn.query(
    'INSERT INTO users (name,email,password_hash,role,company_id) VALUES (?,?,?,?,?)',
    ['BoSoNa Customer','customer@bosona.test',hashPassword('customer123'),'customer',null]
  );
  const [companyOwner] = await conn.query(
    'INSERT INTO users (name,email,password_hash,role,company_id) VALUES (?,?,?,?,?)',
    ['BoSoNa Company','company@bosona.test',hashPassword('company123'),'company',company.insertId]
  );
  await conn.query('UPDATE bus_companies SET owner_id=? WHERE id=?',[companyOwner.insertId,company.insertId]);
  await conn.query(
    'INSERT INTO users (name,email,password_hash,role,company_id) VALUES (?,?,?,?,?)',
    ['BoSoNa Admin','admin@bosona.test',hashPassword('admin123'),'admin',null]
  );
  console.log(`Database ready: ${CITIES.length} cities, ${count} sample trips.`);
  await conn.end();
})().catch(err => { console.error('Setup failed:', err.message); process.exit(1); });
