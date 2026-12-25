const express = require('express');
const cors = require('cors');
const db = require('./db');
const apiRoutes = require('./routes');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/', (req, res) => res.json({ name: 'BoSoNa API', docs: 'See README.md' }));
app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});

app.use('/api', apiRoutes);

module.exports = app;
