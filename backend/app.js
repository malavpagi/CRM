import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

dotenv.config();
const { Pool, types } = pg;

// Keep DATE columns as plain 'YYYY-MM-DD' strings (prevents UTC timezone shifts)
types.setTypeParser(1082, (val) => val);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const app = express();
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

app.use(cors());
app.use(express.json());

const VALID_STATUSES = ['New', 'Contacted', 'Won', 'Lost'];

const validateLead = ({ name, email, phone, status, follow_up_date }) => {
  if (!name?.trim()) return 'Name is required.';
  if (!email?.trim() && !phone?.trim()) return 'At least an email or phone is required.';
  if (status && !VALID_STATUSES.includes(status)) return 'Invalid status.';
  if (follow_up_date && !/^\d{4}-\d{2}-\d{2}$/.test(follow_up_date)) {
    return 'Follow-up date must be YYYY-MM-DD.';
  }
  return null;
};

// Local YYYY-MM-DD helper for seeding dummy leads
const offsetDate = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// JWT Auth Middleware
const requireAuth = (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token.' });
  }
};

// ==================== AUTH ROUTES ====================

app.post('/api/auth/register', async (req, res) => {
  const { name = '', email = '', password = '' } = req.body;
  if (!name.trim() || !email.trim() || password.length < 6) {
    return res.status(400).json({ error: 'Name, email, and password (min 6 chars) are required.' });
  }

  try {
    const cleanEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 10);

    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email`,
      [name.trim(), cleanEmail, passwordHash]
    );
    const user = rows[0];

    // Seed dummy leads for the newly registered user
    const seedLeads = [
      ['Aarav Sharma', 'aarav@acme.in', '9876543210', 'New', offsetDate(-2)],        // Overdue
      ['Priya Nair', 'priya@brighttech.io', null, 'Contacted', offsetDate(-1)],      // Overdue
      ['Rohan Verma', null, '9123456789', 'Contacted', offsetDate(0)],               // Today (not overdue)
      ['Meera Iyer', 'meera@cloudware.com', '9988776655', 'New', offsetDate(3)],     // Future (not overdue)
      ['Kabir Mehta', 'kabir@zenith.co', null, 'Won', offsetDate(-4)],               // Won (never overdue)
      ['Ananya Das', 'ananya@novacorp.in', '9000011111', 'Lost', null],              // Lost (never overdue)
    ];

    for (const [leadName, leadEmail, phone, status, followUpDate] of seedLeads) {
      await pool.query(
        `INSERT INTO leads (user_id, name, email, phone, status, follow_up_date)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [user.id, leadName, leadEmail, phone, status, followUpDate]
      );
    }

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, {
      expiresIn: '7d',
    });
    res.status(201).json({ token, user });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email = '', password = '' } = req.body;
  if (!email.trim() || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [
      email.trim().toLowerCase(),
    ]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, {
      expiresIn: '7d',
    });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== LEAD ROUTES (PROTECTED) ====================

app.get('/api/leads', requireAuth, async (req, res) => {
  try {
    const { search = '', status = '' } = req.query;
    const conditions = ['user_id = $1'];
    const values = [req.user.id];

    if (search.trim()) {
      values.push(`%${search.trim()}%`);
      conditions.push(`name ILIKE $${values.length}`);
    }
    if (status && status !== 'All') {
      values.push(status);
      conditions.push(`status = $${values.length}`);
    }

    const { rows } = await pool.query(
      `SELECT * FROM leads WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC`,
      values
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/leads', requireAuth, async (req, res) => {
  const err = validateLead(req.body);
  if (err) return res.status(400).json({ error: err });

  const { name, email = null, phone = null, status = 'New', follow_up_date = null } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO leads (user_id, name, email, phone, status, follow_up_date)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        req.user.id,
        name.trim(),
        email?.trim() || null,
        phone?.trim() || null,
        status,
        follow_up_date || null,
      ]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/leads/:id', requireAuth, async (req, res) => {
  const err = validateLead(req.body);
  if (err) return res.status(400).json({ error: err });

  const { name, email = null, phone = null, status = 'New', follow_up_date = null } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE leads
       SET name = $1, email = $2, phone = $3, status = $4, follow_up_date = $5
       WHERE id = $6 AND user_id = $7 RETURNING *`,
      [
        name.trim(),
        email?.trim() || null,
        phone?.trim() || null,
        status,
        follow_up_date || null,
        req.params.id,
        req.user.id,
      ]
    );
    if (!rows.length) return res.status(404).json({ error: 'Lead not found.' });
    res.json(rows[0]);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/leads/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM leads WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Lead not found.' });
    res.json({ deletedId: rows[0].id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));