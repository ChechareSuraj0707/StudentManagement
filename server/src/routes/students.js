const express = require('express');
const { pool } = require('../db');

const router = express.Router();

function parsePositiveInt(value, fallback) {
  const n = parseInt(String(value), 10);
  if (Number.isNaN(n) || n < 1) return fallback;
  return n;
}

/** Optional FK: empty, 0, negative, or non-numeric → null (no parent link). */
function parseOptionalParentId(raw) {
  if (raw === '' || raw == null) return null;
  const trimmed = String(raw).trim();
  if (trimmed === '') return null;
  const n = parseInt(trimmed, 10);
  if (Number.isNaN(n) || n < 1) return null;
  return n;
}

async function assertParentExists(client, parentId) {
  if (parentId == null) return;
  const r = await client.query('SELECT 1 FROM students WHERE id = $1', [parentId]);
  if (r.rowCount === 0) {
    const e = new Error(
      'parent_id must be an existing student Id, or leave the field empty if this student has no parent link.'
    );
    e.status = 400;
    throw e;
  }
}

function normalizeMarks(raw) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    const e = new Error('marks must be an array');
    e.status = 400;
    throw e;
  }
  const out = [];
  for (const m of raw) {
    if (!m || typeof m.subject !== 'string' || m.subject.trim() === '') {
      const e = new Error('each mark needs a non-empty subject');
      e.status = 400;
      throw e;
    }
    const score = Number(m.score);
    if (Number.isNaN(score)) {
      const e = new Error('each mark needs a numeric score');
      e.status = 400;
      throw e;
    }
    out.push({ subject: m.subject.trim(), score });
  }
  return out;
}

/** GET /api/students — paginated list */
router.get('/', async (req, res, next) => {
  try {
    const page = parsePositiveInt(req.query.page, 1);
    const limit = Math.min(parsePositiveInt(req.query.limit, 10), 100);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const offset = (page - 1) * limit;

    const params = [];
    let where = '';
    if (search) {
      params.push(`%${search}%`, `%${search}%`);
      where = `WHERE s.name ILIKE $1 OR s.email ILIKE $2`;
    }

    const countSql = `
      SELECT COUNT(*)::int AS c FROM students s
      ${where}
    `;
    const listSql = `
      SELECT s.id, s.name, s.email, s.age, s.parent_id, s.created_at, s.updated_at
      FROM students s
      ${where}
      ORDER BY s.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;

    const countResult = await pool.query(countSql, params);
    const totalCount = countResult.rows[0].c;
    const listParams = [...params, limit, offset];
    const listResult = await pool.query(listSql, listParams);

    const totalPages = Math.max(1, Math.ceil(totalCount / limit));

    res.json({
      data: listResult.rows,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
      },
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/students/:id — one student with marks */
router.get('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: 'Invalid id' });
      return;
    }
    const s = await pool.query(
      `SELECT id, name, email, age, parent_id, created_at, updated_at
       FROM students WHERE id = $1`,
      [id]
    );
    if (s.rowCount === 0) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    const m = await pool.query(
      `SELECT id, subject, score, created_at, updated_at
       FROM marks WHERE student_id = $1 ORDER BY subject`,
      [id]
    );
    res.json({ ...s.rows[0], marks: m.rows });
  } catch (err) {
    next(err);
  }
});

/** POST /api/students */
router.post('/', async (req, res, next) => {
  let client;
  try {
    client = await pool.connect();
    const { name, email, age, parent_id: parentIdRaw, marks: marksRaw } = req.body || {};
    if (!name || !email || age == null) {
      res.status(400).json({ error: 'name, email, and age are required' });
      return;
    }
    const ageNum = parseInt(String(age), 10);
    if (Number.isNaN(ageNum)) {
      res.status(400).json({ error: 'age must be a number' });
      return;
    }
    const parentId = parseOptionalParentId(parentIdRaw);
    const marks = normalizeMarks(marksRaw);

    await client.query('BEGIN');
    await assertParentExists(client, parentId);

    const ins = await client.query(
      `INSERT INTO students (name, email, age, parent_id, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       RETURNING id, name, email, age, parent_id, created_at, updated_at`,
      [String(name).trim(), String(email).trim().toLowerCase(), ageNum, parentId]
    );
    const student = ins.rows[0];

    for (const mk of marks) {
      await client.query(
        `INSERT INTO marks (student_id, subject, score, updated_at)
         VALUES ($1, $2, $3, NOW())`,
        [student.id, mk.subject, mk.score]
      );
    }

    await client.query('COMMIT');
    res.status(201).json(student);
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      res.status(409).json({ error: 'Email already exists' });
      return;
    }
    if (err.code === '23503') {
      res.status(400).json({ error: 'Invalid reference (e.g. parent_id)' });
      return;
    }
    next(err);
  } finally {
    if (client) client.release();
  }
});

/** PUT /api/students/:id */
router.put('/:id', async (req, res, next) => {
  let client;
  try {
    client = await pool.connect();
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: 'Invalid id' });
      return;
    }
    const { name, email, age, parent_id: parentIdRaw, marks: marksRaw } = req.body || {};
    if (!name || !email || age == null) {
      res.status(400).json({ error: 'name, email, and age are required' });
      return;
    }
    const ageNum = parseInt(String(age), 10);
    if (Number.isNaN(ageNum)) {
      res.status(400).json({ error: 'age must be a number' });
      return;
    }
    const parentId = parseOptionalParentId(parentIdRaw);
    if (parentId === id) {
      res.status(400).json({
        error:
          'Parent Id cannot be the same as this student\'s Id. A person cannot be their own parent—clear the field or choose another student.',
      });
      return;
    }
    const marks = normalizeMarks(marksRaw);

    await client.query('BEGIN');

    const exists = await client.query('SELECT 1 FROM students WHERE id = $1', [id]);
    if (exists.rowCount === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    await assertParentExists(client, parentId);

    const upd = await client.query(
      `UPDATE students
       SET name = $1, email = $2, age = $3, parent_id = $4, updated_at = NOW()
       WHERE id = $5
       RETURNING id, name, email, age, parent_id, created_at, updated_at`,
      [String(name).trim(), String(email).trim().toLowerCase(), ageNum, parentId, id]
    );

    await client.query('DELETE FROM marks WHERE student_id = $1', [id]);
    for (const mk of marks) {
      await client.query(
        `INSERT INTO marks (student_id, subject, score, updated_at)
         VALUES ($1, $2, $3, NOW())`,
        [id, mk.subject, mk.score]
      );
    }

    await client.query('COMMIT');
    res.json({ ...upd.rows[0], marks });
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      res.status(409).json({ error: 'Email already exists' });
      return;
    }
    if (err.code === '23503') {
      res.status(400).json({ error: 'Invalid reference (e.g. parent_id)' });
      return;
    }
    next(err);
  } finally {
    if (client) client.release();
  }
});

/** DELETE /api/students/:id */
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      res.status(400).json({ error: 'Invalid id' });
      return;
    }
    const r = await pool.query('DELETE FROM students WHERE id = $1 RETURNING id', [id]);
    if (r.rowCount === 0) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
