require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

const wrap = fn => (req, res) => fn(req, res).catch(err => {
  console.error(err);
  res.status(500).json({ error: 'Server error. Please try again.' });
});

const makeCode = () => 'BSN-' + crypto.randomBytes(3).toString('hex').toUpperCase();
const sessions = new Map();
let financeSchemaPromise;

function ensureFinanceSchema() {
  if (!financeSchemaPromise) {
    financeSchemaPromise = db.query(`
      CREATE TABLE IF NOT EXISTS expenses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        description VARCHAR(150) NOT NULL,
        category VARCHAR(60) NOT NULL,
        amount DECIMAL(10,2) NOT NULL,
        expense_date DATE NOT NULL,
        created_by INT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_expenses_date (expense_date),
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `).catch(error => {
      financeSchemaPromise = null;
      throw error;
    });
  }
  return financeSchemaPromise;
}

function validateExpense(input, current = {}) {
  const description = String(input.description ?? current.description ?? '').trim();
  const category = String(input.category ?? current.category ?? '').trim();
  const amount = Number(input.amount ?? current.amount);
  const expenseDate = String(input.expenseDate ?? current.expense_date ?? '');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(expenseDate) ? new Date(`${expenseDate}T00:00:00.000Z`) : null;

  if (!description || description.length > 150) return { error: 'Description is required and must be 150 characters or fewer.' };
  if (!category || category.length > 60) return { error: 'Category is required and must be 60 characters or fewer.' };
  if (!Number.isFinite(amount) || amount <= 0 || amount > 99999999.99)
    return { error: 'Amount must be greater than zero and no more than 99,999,999.99.' };
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== expenseDate)
    return { error: 'Enter a valid expense date.' };

  return { expense: { description, category, amount: Math.round(amount * 100) / 100, expenseDate } };
}

const hashPassword = password => {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
};
const verifyPassword = (password, stored) => {
  const [salt, expected] = String(stored).split(':');
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
};
const auth = (req, res, next) => {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const user = sessions.get(token);
  if (!user) return res.status(401).json({ error: 'Please log in.' });
  req.user = user;
  next();
};
const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have access to this page.' });
  next();
};
const optionalAuth = (req, res, next) => {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  req.user = sessions.get(token) || null;
  next();
};

const TRIP_SQL = `
  SELECT t.id, o.name AS \`from\`, d.name AS \`to\`, t.depart_at AS departAt, t.arrive_at AS arriveAt,
         t.price, t.bus_type AS busType, t.total_seats AS totalSeats,c.name AS company,
         t.total_seats - (SELECT COUNT(*) FROM booking_seats s WHERE s.trip_id = t.id) AS availableSeats
  FROM trips t
  JOIN cities o ON o.id = t.origin_id
  JOIN cities d ON d.id = t.destination_id
  LEFT JOIN bus_companies c ON c.id = t.company_id`;

// Health check (the front end uses this to tell live data from sample data)
app.get('/', (req, res) => res.json({ name: 'BoSoNa API', docs: 'See README.md' }));
app.get('/api/health', async (req, res) => {
  try { await db.query('SELECT 1'); res.json({ ok: true }); }
  catch { res.status(503).json({ ok: false }); }
});

app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, email, password } = req.body || {};
  const role = 'customer';
  if (!name || !email || !password || password.length < 6)
    return res.status(400).json({ error: 'Enter your name, a valid email and a password of at least 6 characters.' });
  if (!['customer', 'company', 'admin'].includes(role))
    return res.status(400).json({ error: 'Invalid role.' });
  const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [String(email).trim().toLowerCase()]);
  if (existing.length) return res.status(409).json({ error: 'An account already uses this email.' });
  const [result] = await db.query(
    'INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
    [String(name).trim().slice(0, 100), String(email).trim().toLowerCase().slice(0, 120), hashPassword(password), role]
  );
  const token = crypto.randomBytes(24).toString('hex');
  const user = { id: result.insertId, name: String(name).trim(), email: String(email).trim().toLowerCase(), role, companyId: null };
  sessions.set(token, user);
  res.status(201).json({ token, user });
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const [rows] = await db.query('SELECT id,name,email,password_hash,role,company_id AS companyId FROM users WHERE email = ?', [String(email || '').trim().toLowerCase()]);
  if (!rows.length || !verifyPassword(password || '', rows[0].password_hash))
    return res.status(401).json({ error: 'Incorrect email or password.' });
  const token = crypto.randomBytes(24).toString('hex');
  const user = { id: rows[0].id, name: rows[0].name, email: rows[0].email, role: rows[0].role, companyId: rows[0].companyId };
  sessions.set(token, user);
  res.json({ token, user });
}));

app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));

app.get('/api/buses', optionalAuth, wrap(async (req, res) => {
  let sql=`SELECT b.id,b.name,b.plate_number AS plateNumber,b.bus_type AS busType,b.total_seats AS totalSeats,
                  c.name AS company,b.company_id AS companyId
           FROM buses b JOIN bus_companies c ON c.id=b.company_id`;
  const params=[];
  if (req.user?.role==='company') { sql+=' WHERE b.company_id=?'; params.push(req.user.companyId); }
  sql+=' ORDER BY b.name';
  const [rows] = await db.query(sql,params);
  res.json(rows);
}));

app.post('/api/buses', auth, requireRole('company','admin'), wrap(async (req, res) => {
  const { name, plateNumber, busType = 'Standard', totalSeats = 32 } = req.body || {};
  if (!name || !plateNumber) return res.status(400).json({ error: 'Bus name and plate number are required.' });
  if (!req.user.companyId && req.user.role === 'company') return res.status(403).json({ error: 'No bus company is linked to this account.' });
  const companyId = req.user.role === 'admin' ? req.body.companyId : req.user.companyId;
  if (!companyId) return res.status(400).json({ error: 'Choose a bus company.' });
  const [result] = await db.query(
    'INSERT INTO buses (company_id,name,plate_number,bus_type,total_seats) VALUES (?,?,?,?,?)',
    [companyId, String(name).trim().slice(0,100), String(plateNumber).trim().slice(0,30), String(busType).trim().slice(0,40), Math.min(60,Math.max(10,Number(totalSeats)||32))]
  );
  res.status(201).json({ id: result.insertId });
}));

app.put('/api/buses/:id', auth, requireRole('company','admin'), wrap(async (req,res) => {
  const [[bus]] = await db.query('SELECT * FROM buses WHERE id=?',[req.params.id]);
  if (!bus) return res.status(404).json({error:'Bus not found.'});
  if (req.user.role==='company' && req.user.companyId !== bus.company_id)
    return res.status(403).json({error:'You can update only your own buses.'});
  const name=req.body.name ?? bus.name;
  const plateNumber=req.body.plateNumber ?? bus.plate_number;
  const busType=req.body.busType ?? bus.bus_type;
  const totalSeats=req.body.totalSeats ?? bus.total_seats;
  await db.query(
    'UPDATE buses SET name=?,plate_number=?,bus_type=?,total_seats=? WHERE id=?',
    [String(name).trim().slice(0,100),String(plateNumber).trim().slice(0,30),String(busType).trim().slice(0,40),Math.min(60,Math.max(10,Number(totalSeats)||32)),req.params.id]
  );
  res.json({ok:true});
}));

app.delete('/api/buses/:id', auth, requireRole('company','admin'), wrap(async (req,res) => {
  const [[bus]] = await db.query('SELECT * FROM buses WHERE id=?',[req.params.id]);
  if (!bus) return res.status(404).json({error:'Bus not found.'});
  if (req.user.role==='company' && req.user.companyId !== bus.company_id)
    return res.status(403).json({error:'You can delete only your own buses.'});
  const [[inUse]]=await db.query('SELECT COUNT(*) AS count FROM trips WHERE bus_id=?',[req.params.id]);
  if(inUse.count>0)return res.status(409).json({error:'Delete this bus’s schedules before deleting the bus.'});
  await db.query('DELETE FROM buses WHERE id=?',[req.params.id]);
  res.json({ok:true});
}));

app.get('/api/routes', wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.id,o.name AS origin,d.name AS destination,r.duration_minutes AS durationMinutes
     FROM routes r JOIN cities o ON o.id=r.origin_id JOIN cities d ON d.id=r.destination_id ORDER BY o.name,d.name`);
  res.json(rows);
}));

app.post('/api/routes', auth, requireRole('company','admin'), wrap(async (req, res) => {
  const { originId, destinationId, durationMinutes } = req.body || {};
  if (!originId || !destinationId || Number(originId) === Number(destinationId))
    return res.status(400).json({ error: 'Choose two different cities.' });
  const [result] = await db.query(
    'INSERT INTO routes (origin_id,destination_id,duration_minutes) VALUES (?,?,?)',
    [originId,destinationId,Math.max(30,Number(durationMinutes)||60)]
  );
  res.status(201).json({ id: result.insertId });
}));

app.put('/api/routes/:id', auth, requireRole('company','admin'), wrap(async (req,res) => {
  const [[route]] = await db.query('SELECT * FROM routes WHERE id=?',[req.params.id]);
  if (!route) return res.status(404).json({error:'Route not found.'});
  const originId=req.body.originId ?? route.origin_id;
  const destinationId=req.body.destinationId ?? route.destination_id;
  if (Number(originId)===Number(destinationId)) return res.status(400).json({error:'Choose two different cities.'});
  await db.query(
    'UPDATE routes SET origin_id=?,destination_id=?,duration_minutes=? WHERE id=?',
    [originId,destinationId,Math.max(30,Number(req.body.durationMinutes ?? route.duration_minutes)||30),req.params.id]
  );
  res.json({ok:true});
}));

app.delete('/api/routes/:id', auth, requireRole('company','admin'), wrap(async (req,res) => {
  const [[inUse]]=await db.query('SELECT COUNT(*) AS count FROM trips t JOIN routes r ON r.origin_id=t.origin_id AND r.destination_id=t.destination_id WHERE r.id=?',[req.params.id]);
  if(inUse.count>0)return res.status(409).json({error:'Delete schedules using this route before deleting the route.'});
  await db.query('DELETE FROM schedules WHERE route_id=?',[req.params.id]);
  await db.query('DELETE FROM routes WHERE id=?',[req.params.id]);
  res.json({ok:true});
}));

app.post('/api/schedules', auth, requireRole('company','admin'), wrap(async (req,res) => {
  const { busId, routeId, departAt, price } = req.body || {};
  if (!busId || !routeId || !departAt) return res.status(400).json({ error: 'Bus, route and departure time are required.' });
  const [[bus]] = await db.query(
    'SELECT b.*,c.id AS companyId FROM buses b JOIN bus_companies c ON c.id=b.company_id WHERE b.id=?',
    [busId]
  );
  if (!bus) return res.status(404).json({ error:'Bus not found.' });
  if (req.user.role==='company' && req.user.companyId !== bus.companyId)
    return res.status(403).json({ error:'You can change only your own buses.' });
  const [[route]] = await db.query(
    `SELECT r.duration_minutes AS duration,o.name AS origin,d.name AS destination,
            r.origin_id AS originId,r.destination_id AS destinationId
     FROM routes r JOIN cities o ON o.id=r.origin_id JOIN cities d ON d.id=r.destination_id WHERE r.id=?`,
    [routeId]
  );
  if (!route) return res.status(404).json({ error:'Route not found.' });
  const depart = new Date(String(departAt).replace(' ','T'));
  if (Number.isNaN(depart.getTime())) return res.status(400).json({ error:'Invalid departure time.' });
  const arrive = new Date(depart.getTime()+Number(route.duration)*60000);
  const fmt = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:00`;
  const [result] = await db.query(
    'INSERT INTO trips (company_id,bus_id,origin_id,destination_id,depart_at,arrive_at,price,bus_type,total_seats) VALUES (?,?,?,?,?,?,?,?,?)',
    [bus.companyId,busId,route.originId,route.destinationId,fmt(depart),fmt(arrive),Math.max(1,Number(price)||1),bus.bus_type,bus.total_seats]
  );
  await db.query(
    'INSERT INTO schedules (company_id,bus_id,route_id,depart_at,arrive_at,price) VALUES (?,?,?,?,?,?)',
    [bus.companyId,busId,routeId,fmt(depart),fmt(arrive),Math.max(1,Number(price)||1)]
  );
  res.status(201).json({ id:result.insertId });
}));

app.get('/api/schedules', optionalAuth, wrap(async (req,res) => {
  let sql=`SELECT t.id,t.depart_at AS departAt,t.arrive_at AS arriveAt,t.price,t.bus_type AS busType,
                  o.name AS origin,d.name AS destination,b.name AS busName,c.name AS company
           FROM trips t JOIN buses b ON b.id=t.bus_id JOIN bus_companies c ON c.id=t.company_id
           JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id`;
  const params=[];
  if(req.user?.role==='company'){sql+=' WHERE t.company_id=?';params.push(req.user.companyId);}
  sql+=' ORDER BY t.depart_at DESC';
  const [rows]=await db.query(sql,params);
  res.json(rows);
}));

app.delete('/api/schedules/:id', auth, requireRole('company','admin'), wrap(async (req,res) => {
  const [[trip]]=await db.query('SELECT company_id FROM trips WHERE id=?',[req.params.id]);
  if (!trip) return res.status(404).json({error:'Schedule not found.'});
  if (req.user.role==='company' && req.user.companyId!==trip.company_id)
    return res.status(403).json({error:'You can delete only your own schedules.'});
  await db.query(
    'DELETE FROM schedules WHERE depart_at=(SELECT depart_at FROM trips WHERE id=?) AND bus_id=(SELECT bus_id FROM trips WHERE id=?)',
    [req.params.id,req.params.id]
  );
  await db.query('DELETE FROM trips WHERE id=?',[req.params.id]);
  res.json({ok:true});
}));

app.put('/api/schedules/:id', auth, requireRole('company','admin'), wrap(async (req,res) => {
  const [[trip]]=await db.query('SELECT * FROM trips WHERE id=?',[req.params.id]);
  if (!trip) return res.status(404).json({error:'Schedule not found.'});
  if (req.user.role==='company' && req.user.companyId!==trip.company_id)
    return res.status(403).json({error:'You can edit only your own schedules.'});
  const departAt=req.body.departAt ?? trip.depart_at;
  const price=req.body.price ?? trip.price;
  const depart=new Date(String(departAt).replace(' ','T'));
  if (Number.isNaN(depart.getTime())) return res.status(400).json({error:'Invalid departure time.'});
  const [[route]]=await db.query(
    'SELECT duration_minutes FROM routes WHERE origin_id=? AND destination_id=? LIMIT 1',
    [trip.origin_id,trip.destination_id]
  );
  const arrive=new Date(depart.getTime()+Number(route?.duration_minutes || 60)*60000);
  const fmt=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}:00`;
  await db.query(
    'UPDATE trips SET depart_at=?,arrive_at=?,price=? WHERE id=?',
    [fmt(depart),fmt(arrive),Math.max(1,Number(price)||1),req.params.id]
  );
  await db.query(
    'UPDATE schedules SET depart_at=?,arrive_at=?,price=? WHERE depart_at=? AND bus_id=?',
    [fmt(depart),fmt(arrive),Math.max(1,Number(price)||1),trip.depart_at,trip.bus_id]
  );
  res.json({ok:true});
}));

app.get('/api/company/bookings', auth, requireRole('company','admin'), wrap(async (req,res) => {
  let sql=`SELECT b.code,b.passenger_name AS passenger,b.phone,b.status,b.total_price AS totalPrice,
                  b.created_at AS createdAt,
                  (SELECT GROUP_CONCAT(bs.seat_no ORDER BY bs.seat_no SEPARATOR ', ')
                   FROM booking_seats bs WHERE bs.booking_id=b.id) AS seats,
                  t.depart_at AS departAt,o.name AS origin,d.name AS destination
           FROM bookings b JOIN trips t ON t.id=b.trip_id
           JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id`;
  const params=[];
  if (req.user.role==='company') { sql+=' WHERE t.company_id=?'; params.push(req.user.companyId); }
  sql+=' ORDER BY b.created_at DESC';
  const [rows]=await db.query(sql,params);
  res.json(rows);
}));

app.get('/api/admin/reports', auth, requireRole('admin'), wrap(async (req,res) => {
  const [[summary]] = await db.query(
    `SELECT COUNT(*) AS bookings,COALESCE(SUM(total_price),0) AS sales
     FROM bookings WHERE status != 'cancelled'`);
  const [companies] = await db.query(
    `SELECT c.name,COUNT(b.id) AS bookings,COALESCE(SUM(b.total_price),0) AS sales
     FROM bus_companies c LEFT JOIN trips t ON t.company_id=c.id
     LEFT JOIN bookings b ON b.trip_id=t.id AND b.status != 'cancelled'
     GROUP BY c.id,c.name ORDER BY sales DESC`);
  res.json({ summary, companies });
}));

app.get('/api/admin/finance', auth, requireRole('admin'), wrap(async (req,res) => {
  await ensureFinanceSchema();
  const [[incomeRow]] = await db.query(
    `SELECT COALESCE(SUM(p.amount),0) AS income,COUNT(DISTINCT b.id) AS paidBookings
     FROM payments p JOIN bookings b ON b.id=p.booking_id
     WHERE p.status='paid' AND b.status != 'cancelled'`);
  const [[expenseRow]] = await db.query('SELECT COALESCE(SUM(amount),0) AS expenses FROM expenses');
  const [records] = await db.query(
    `SELECT id,description,category,amount,expense_date AS expenseDate,created_at AS createdAt
     FROM expenses ORDER BY expense_date DESC,id DESC`);
  const [[currentMonthRow]] = await db.query("SELECT DATE_FORMAT(CURRENT_DATE,'%Y-%m') AS currentMonth");
  const [year, month] = currentMonthRow.currentMonth.split('-').map(Number);
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - 5 + index, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const startDate = `${months[0]}-01`;
  const [incomeByMonth, expensesByMonth] = await Promise.all([
    db.query(
      `SELECT DATE_FORMAT(p.paid_at,'%Y-%m') AS month,COALESCE(SUM(p.amount),0) AS total
       FROM payments p JOIN bookings b ON b.id=p.booking_id
       WHERE p.status='paid' AND b.status != 'cancelled' AND p.paid_at >= ?
       GROUP BY DATE_FORMAT(p.paid_at,'%Y-%m')`,
      [startDate]
    ),
    db.query(
      `SELECT DATE_FORMAT(expense_date,'%Y-%m') AS month,COALESCE(SUM(amount),0) AS total
       FROM expenses WHERE expense_date >= ?
       GROUP BY DATE_FORMAT(expense_date,'%Y-%m')`,
      [startDate]
    )
  ]);
  const incomeByMonthMap = new Map(incomeByMonth[0].map(row => [row.month, Number(row.total)]));
  const expensesByMonthMap = new Map(expensesByMonth[0].map(row => [row.month, Number(row.total)]));
  const monthly = months.map(monthKey => {
    const monthlyIncome = incomeByMonthMap.get(monthKey) || 0;
    const monthlyExpenses = expensesByMonthMap.get(monthKey) || 0;
    return { month: monthKey, income: monthlyIncome, expenses: monthlyExpenses, outcome: monthlyIncome - monthlyExpenses };
  });
  const income = Number(incomeRow.income);
  const expenses = Number(expenseRow.expenses);
  res.json({
    income,
    expenses,
    outcome: income - expenses,
    paidBookings: Number(incomeRow.paidBookings),
    monthly,
    records: records.map(record => ({ ...record, amount: Number(record.amount) }))
  });
}));

app.post('/api/admin/expenses', auth, requireRole('admin'), wrap(async (req,res) => {
  await ensureFinanceSchema();
  const validated = validateExpense(req.body || {});
  if (validated.error) return res.status(400).json({ error: validated.error });
  const { description, category, amount, expenseDate } = validated.expense;
  const [result] = await db.query(
    'INSERT INTO expenses (description,category,amount,expense_date,created_by) VALUES (?,?,?,?,?)',
    [description, category, amount, expenseDate, req.user.id]
  );
  res.status(201).json({ id: result.insertId });
}));

app.put('/api/admin/expenses/:id', auth, requireRole('admin'), wrap(async (req,res) => {
  await ensureFinanceSchema();
  const [[current]] = await db.query('SELECT * FROM expenses WHERE id=?', [req.params.id]);
  if (!current) return res.status(404).json({ error: 'Expense not found.' });
  const validated = validateExpense(req.body || {}, current);
  if (validated.error) return res.status(400).json({ error: validated.error });
  const { description, category, amount, expenseDate } = validated.expense;
  await db.query(
    'UPDATE expenses SET description=?,category=?,amount=?,expense_date=? WHERE id=?',
    [description, category, amount, expenseDate, req.params.id]
  );
  res.json({ ok: true });
}));

app.delete('/api/admin/expenses/:id', auth, requireRole('admin'), wrap(async (req,res) => {
  await ensureFinanceSchema();
  const [result] = await db.query('DELETE FROM expenses WHERE id=?', [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Expense not found.' });
  res.json({ ok: true });
}));

app.get('/api/admin/users', auth, requireRole('admin'), wrap(async (req,res) => {
  const [rows]=await db.query(
    'SELECT id,name,email,role,company_id AS companyId,created_at AS createdAt FROM users ORDER BY created_at DESC');
  res.json(rows);
}));

app.get('/api/admin/companies', auth, requireRole('admin'), wrap(async (req,res) => {
  const [rows]=await db.query(
    `SELECT c.id,c.name,c.phone,u.name AS ownerName,u.email AS ownerEmail
     FROM bus_companies c LEFT JOIN users u ON u.id=c.owner_id ORDER BY c.name`);
  res.json(rows);
}));

app.post('/api/admin/companies', auth, requireRole('admin'), wrap(async (req,res) => {
  const {name,phone='',ownerId=null}=req.body||{};
  if (!name) return res.status(400).json({error:'Company name is required.'});
  const [result]=await db.query(
    'INSERT INTO bus_companies (name,phone,owner_id) VALUES (?,?,?)',
    [String(name).trim().slice(0,100),String(phone).trim().slice(0,30),ownerId||null]
  );
  res.status(201).json({id:result.insertId});
}));

app.put('/api/admin/companies/:id', auth, requireRole('admin'), wrap(async (req,res) => {
  const [[company]]=await db.query('SELECT * FROM bus_companies WHERE id=?',[req.params.id]);
  if (!company) return res.status(404).json({error:'Company not found.'});
  await db.query(
    'UPDATE bus_companies SET name=?,phone=?,owner_id=? WHERE id=?',
    [
      String(req.body.name ?? company.name).trim().slice(0,100),
      String(req.body.phone ?? company.phone ?? '').trim().slice(0,30),
      req.body.ownerId ?? company.owner_id,
      req.params.id
    ]
  );
  res.json({ok:true});
}));

app.delete('/api/admin/companies/:id', auth, requireRole('admin'), wrap(async (req,res) => {
  const [[inUse]]=await db.query(
    'SELECT COUNT(*) AS count FROM trips WHERE company_id=?',
    [req.params.id]
  );
  if (inUse.count>0) return res.status(409).json({error:'Delete this company’s buses and schedules before deleting the company.'});
  await db.query('UPDATE users SET company_id=NULL WHERE company_id=?',[req.params.id]);
  await db.query('DELETE FROM bus_companies WHERE id=?',[req.params.id]);
  res.json({ok:true});
}));

app.put('/api/admin/users/:id', auth, requireRole('admin'), wrap(async (req,res) => {
  const [[user]]=await db.query('SELECT * FROM users WHERE id=?',[req.params.id]);
  if (!user) return res.status(404).json({error:'User not found.'});
  if (Number(req.params.id)===req.user.id && req.body.role && req.body.role!==user.role)
    return res.status(400).json({error:'You cannot change your own admin role.'});
  if (req.body.role && !['customer','company','admin'].includes(req.body.role))
    return res.status(400).json({error:'Invalid role.'});
  await db.query(
    'UPDATE users SET name=?,email=?,role=?,company_id=? WHERE id=?',
    [
      String(req.body.name ?? user.name).trim().slice(0,100),
      String(req.body.email ?? user.email).trim().toLowerCase().slice(0,120),
      req.body.role ?? user.role,
      req.body.companyId ?? user.company_id,
      req.params.id
    ]
  );
  res.json({ok:true});
}));

app.delete('/api/admin/users/:id', auth, requireRole('admin'), wrap(async (req,res) => {
  if (Number(req.params.id)===req.user.id)
    return res.status(400).json({error:'You cannot delete the currently logged-in admin.'});
  await db.query('UPDATE bookings SET user_id=NULL WHERE user_id=?',[req.params.id]);
  await db.query('DELETE FROM users WHERE id=?',[req.params.id]);
  res.json({ok:true});
}));

app.get('/api/admin/bookings', auth, requireRole('admin'), wrap(async (req,res) => {
  const [rows]=await db.query(
    `SELECT b.id,b.code,b.passenger_name AS passenger,b.phone,b.email,b.status,b.total_price AS totalPrice,
            b.trip_id AS tripId,t.depart_at AS departAt,o.name AS origin,d.name AS destination
     FROM bookings b JOIN trips t ON t.id=b.trip_id
     JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id
     ORDER BY b.created_at DESC`);
  res.json(rows);
}));

app.put('/api/admin/bookings/:id', auth, requireRole('admin'), wrap(async (req,res) => {
  const [[booking]]=await db.query('SELECT * FROM bookings WHERE id=?',[req.params.id]);
  if (!booking) return res.status(404).json({error:'Booking not found.'});
  if (req.body.status && !['pending','confirmed','cancelled'].includes(req.body.status))
    return res.status(400).json({error:'Invalid booking status.'});
  await db.query(
    'UPDATE bookings SET passenger_name=?,phone=?,email=?,status=? WHERE id=?',
    [
      String(req.body.passengerName ?? booking.passenger_name).trim().slice(0,100),
      String(req.body.phone ?? booking.phone).trim().slice(0,30),
      req.body.email ?? booking.email,
      req.body.status ?? booking.status,
      req.params.id
    ]
  );
  res.json({ok:true});
}));

app.delete('/api/admin/bookings/:id', auth, requireRole('admin'), wrap(async (req,res) => {
  await db.query('DELETE FROM payments WHERE booking_id=?',[req.params.id]);
  await db.query('DELETE FROM bookings WHERE id=?',[req.params.id]);
  res.json({ok:true});
}));

app.get('/api/cities', wrap(async (req, res) => {
  const [rows] = await db.query('SELECT name FROM cities ORDER BY name');
  res.json(rows.map(r => r.name));
}));

// GET /api/trips?from=Phnom Penh&to=Siem Reap&date=2026-12-25&passengers=2
app.get('/api/trips', wrap(async (req, res) => {
  const { from, to, date, passengers } = req.query;
  const where = ['t.depart_at > NOW()'];
  const params = [];
  if (from) { where.push('o.name = ?'); params.push(from); }
  if (to) { where.push('d.name = ?'); params.push(to); }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) { where.push('DATE(t.depart_at) = ?'); params.push(date); }
  const need = Math.max(1, parseInt(passengers, 10) || 1);
  const [rows] = await db.query(
    `${TRIP_SQL} WHERE ${where.join(' AND ')} HAVING availableSeats >= ? ORDER BY t.depart_at LIMIT 60`,
    [...params, need]
  );
  res.json(rows);
}));

app.get('/api/trips/:id/seats', wrap(async (req, res) => {
  const [trips] = await db.query(`${TRIP_SQL} WHERE t.id = ?`, [req.params.id]);
  if (!trips.length) return res.status(404).json({ error: 'Trip not found.' });
  const [taken] = await db.query('SELECT seat_no FROM booking_seats WHERE trip_id = ? ORDER BY seat_no', [req.params.id]);
  res.json({ trip: trips[0], taken: taken.map(r => r.seat_no) });
}));

// POST /api/bookings  { tripId, seats:[1,2], name, phone, email }
app.post('/api/bookings', optionalAuth, wrap(async (req, res) => {
  const { tripId, seats, name, phone, email } = req.body || {};
  if (!tripId || !Array.isArray(seats) || !seats.length || seats.length > 6)
    return res.status(400).json({ error: 'Choose between 1 and 6 seats.' });
  if (!name || !String(name).trim() || !phone || !/^[0-9+\s-]{7,20}$/.test(phone))
    return res.status(400).json({ error: 'Please enter your name and a valid phone number.' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[trip]] = await conn.query('SELECT * FROM trips WHERE id = ? AND depart_at > NOW() FOR UPDATE', [tripId]);
    if (!trip) { await conn.rollback(); return res.status(404).json({ error: 'This trip is not available.' }); }
    const clean = [...new Set(seats.map(Number))];
    if (clean.some(s => !Number.isInteger(s) || s < 1 || s > trip.total_seats)) {
      await conn.rollback();
      return res.status(400).json({ error: 'Invalid seat number.' });
    }
    const code = makeCode();
    const total = (Number(trip.price) * clean.length).toFixed(2);
    const [b] = await conn.query(
      'INSERT INTO bookings (code, trip_id, user_id, passenger_name, phone, email, total_price) VALUES (?,?,?,?,?,?,?)',
      [code, tripId, req.user?.id || null, String(name).trim().slice(0, 100), phone, email || null, total]
    );
    try {
      for (const s of clean)
        await conn.query('INSERT INTO booking_seats (booking_id, trip_id, seat_no) VALUES (?,?,?)', [b.insertId, tripId, s]);
    } catch (e) {
      await conn.rollback();
      if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Sorry, one of those seats was just taken. Please choose again.' });
      throw e;
    }
    await conn.query(
      'INSERT INTO payments (booking_id,amount,method,status,paid_at) VALUES (?,?,?,\'paid\',NOW())',
      [b.insertId,total,'simulated']
    );
    await conn.commit();
    res.status(201).json({ code, seats: clean, totalPrice: Number(total) });
  } catch (e) {
    try { await conn.rollback(); } catch (_) {}
    throw e;
  } finally {
    conn.release();
  }
}));

app.post('/api/payments', wrap(async (req,res) => {
  const { bookingCode }=req.body||{};
  if (!bookingCode) return res.status(400).json({error:'Booking code is required.'});
  const [[booking]]=await db.query('SELECT id,total_price FROM bookings WHERE code=?',[String(bookingCode).toUpperCase()]);
  if (!booking) return res.status(404).json({error:'Booking not found.'});
  await db.query(
    'UPDATE payments SET status=\'paid\',paid_at=NOW(),method=\'simulated\' WHERE booking_id=?',
    [booking.id]
  );
  await db.query("UPDATE bookings SET status='confirmed' WHERE id=?",[booking.id]);
  res.json({ok:true,status:'paid',amount:Number(booking.total_price),method:'simulated'});
}));

async function loadBooking(code) {
  const [rows] = await db.query(
    `SELECT b.code, b.passenger_name AS name, b.phone, b.status, b.total_price AS totalPrice, b.trip_id AS tripId,
            o.name AS \`from\`, d.name AS \`to\`, t.depart_at AS departAt, t.arrive_at AS arriveAt, t.bus_type AS busType
     FROM bookings b JOIN trips t ON t.id = b.trip_id
     JOIN cities o ON o.id = t.origin_id JOIN cities d ON d.id = t.destination_id
     WHERE b.code = ?`, [code]);
  if (!rows.length) return null;
  const [seats] = await db.query(
    'SELECT seat_no FROM booking_seats s JOIN bookings b ON b.id = s.booking_id WHERE b.code = ? ORDER BY seat_no', [code]);
  return { ...rows[0], seats: seats.map(s => s.seat_no) };
}

app.get('/api/bookings/my', auth, wrap(async (req, res) => {
  const [rows] = await db.query(
    `SELECT b.code,b.status,b.total_price AS totalPrice,b.trip_id AS tripId,
            o.name AS \`from\`,d.name AS \`to\`,t.depart_at AS departAt,t.arrive_at AS arriveAt,t.bus_type AS busType
     FROM bookings b JOIN trips t ON t.id=b.trip_id
     JOIN cities o ON o.id=t.origin_id JOIN cities d ON d.id=t.destination_id
     WHERE b.user_id=?
     ORDER BY t.depart_at DESC`, [req.user.id]);
  for (const b of rows) {
    const [seats] = await db.query(
      'SELECT seat_no FROM booking_seats s JOIN bookings bb ON bb.id=s.booking_id WHERE bb.code=? ORDER BY seat_no',[b.code]);
    b.seats=seats.map(r=>r.seat_no);
  }
  res.json(rows);
}));

app.get('/api/bookings/:code', wrap(async (req, res) => {
  const b = await loadBooking(req.params.code.toUpperCase());
  if (!b) return res.status(404).json({ error: 'No booking found with that code.' });
  res.json(b);
}));

// Cancel: allowed more than 24 hours before departure. The seats are released.
app.post('/api/bookings/:code/cancel', wrap(async (req, res) => {
  const code = req.params.code.toUpperCase();
  const b = await loadBooking(code);
  if (!b) return res.status(404).json({ error: 'No booking found with that code.' });
  if (b.status === 'cancelled') return res.status(400).json({ error: 'This booking is already cancelled.' });
  if (new Date(b.departAt.replace(' ', 'T')).getTime() - Date.now() < 24 * 3600 * 1000)
    return res.status(400).json({ error: 'Bookings can only be cancelled more than 24 hours before departure.' });
  await db.query('DELETE s FROM booking_seats s JOIN bookings b ON b.id = s.booking_id WHERE b.code = ?', [code]);
  await db.query("UPDATE bookings SET status = 'cancelled' WHERE code = ?", [code]);
  await db.query(
    `UPDATE payments p JOIN bookings b ON b.id=p.booking_id
     SET p.status='refunded' WHERE b.code=?`,
    [code]
  );
  res.json({ ...b, status: 'cancelled', seats: [] });
}));

app.post('/api/contact', wrap(async (req, res) => {
  const { name, email, message } = req.body || {};
  if (!name || !email || !message || !/^\S+@\S+\.\S+$/.test(email))
    return res.status(400).json({ error: 'Please fill in your name, a valid email and a message.' });
  await db.query('INSERT INTO contact_messages (name, email, message) VALUES (?,?,?)',
    [String(name).slice(0, 100), String(email).slice(0, 120), String(message).slice(0, 2000)]);
  res.status(201).json({ ok: true });
}));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`BoSoNa API running at http://localhost:${PORT}`));
