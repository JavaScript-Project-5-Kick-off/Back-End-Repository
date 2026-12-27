const express = require('express');
const db = require('../../db');
const { wrap } = require('../../lib/http');
const { ensureFinanceSchema, validateExpense } = require('../../lib/finance');

const router = express.Router();

router.get('/finance', wrap(async (req, res) => {
  await ensureFinanceSchema();
  const [[incomeRow]] = await db.query(
    `SELECT COALESCE(SUM(p.amount),0) AS income,COUNT(DISTINCT b.id) AS paidBookings
     FROM payments p JOIN bookings b ON b.id=p.booking_id
     WHERE p.status='paid' AND b.status != 'cancelled'`
  );
  const [[expenseRow]] = await db.query('SELECT COALESCE(SUM(amount),0) AS expenses FROM expenses');
  const [records] = await db.query(
    `SELECT id,description,category,amount,expense_date AS expenseDate,created_at AS createdAt
     FROM expenses ORDER BY expense_date DESC,id DESC`
  );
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

router.post('/expenses', wrap(async (req, res) => {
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

router.put('/expenses/:id', wrap(async (req, res) => {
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

router.delete('/expenses/:id', wrap(async (req, res) => {
  await ensureFinanceSchema();
  const [result] = await db.query('DELETE FROM expenses WHERE id=?', [req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Expense not found.' });
  res.json({ ok: true });
}));

module.exports = router;
