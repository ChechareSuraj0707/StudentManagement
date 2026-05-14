require('dotenv').config();
const express = require('express');
const cors = require('cors');
const studentsRouter = require('./routes/students');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

const corsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || corsOrigins.length === 0) return cb(null, true);
      if (corsOrigins.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
  })
);
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/students', studentsRouter);

function isDbUnreachable(err) {
  if (!err) return false;
  if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') return true;
  if (err.name === 'AggregateError' && Array.isArray(err.errors)) {
    return err.errors.some((e) => e && (e.code === 'ECONNREFUSED' || e.code === 'ENOTFOUND'));
  }
  return false;
}

app.use((err, _req, res, _next) => {
  console.error(err);
  if (isDbUnreachable(err)) {
    res.status(503).json({
      error:
        'Database is unreachable. Start PostgreSQL and set DATABASE_URL in server/.env (see .env.example).',
    });
    return;
  }
  const status = err.status || 500;
  res.status(status).json({
    error: err.message || 'Internal Server Error',
    details: err.details,
  });
});

const { pool } = require('./db');

async function start() {
  if (!process.env.DATABASE_URL) {
    console.error(
      'Missing DATABASE_URL. Copy server/.env.example to server/.env and set your PostgreSQL connection string.'
    );
    process.exit(1);
  }
  try {
    await pool.query('SELECT 1');
  } catch (err) {
    console.error('PostgreSQL connection failed:', err.code || err.name || err.message);
    if (err.name === 'AggregateError' && err.errors?.length) {
      err.errors.forEach((e) => console.error(' ', e.code, e.message));
    }
    console.error(
      'Fix: 1) Install and start PostgreSQL. 2) Create DB and run database/schema.sql. 3) Put the correct URL in server/.env as DATABASE_URL.'
    );
    process.exit(1);
  }
  app.listen(PORT, () => {
    console.log(`API listening on http://localhost:${PORT}`);
  });
}

start();
