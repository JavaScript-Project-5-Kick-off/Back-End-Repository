const db = require('../db');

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

module.exports = { ensureFinanceSchema, validateExpense };
