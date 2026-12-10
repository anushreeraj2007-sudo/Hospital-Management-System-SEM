const router = require('express').Router();
const jwt = require('jsonwebtoken');
const { User, Patient } = require('../models');

const sign = (u) => {
  const payload = { id: u._id, role: u.role, name: u.name || u.username, refId: u.refId || null };
  return { token: jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '8h' }), user: payload };
};

// FR1: login
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const u = await User.findOne({ username: (username || '').toLowerCase().trim() });
    if (!u || !(await u.check(password || ''))) return res.status(400).json({ error: 'Incorrect username or password.' });
    res.json(sign(u));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Patient self-registration (creates a Patient record + patient login)
router.post('/register', async (req, res) => {
  try {
    const { name, age, gender, phone, username, password } = req.body;
    if (!name || !username || !password) return res.status(400).json({ error: 'Name, username and password are required.' });
    if (await User.findOne({ username: username.toLowerCase().trim() })) return res.status(400).json({ error: 'That username is taken.' });
    const p = await Patient.create({ name, age, gender, phone });
    const u = await User.create({ username, password, role: 'patient', name, refId: p._id });
    res.status(201).json(sign(u));
  } catch (e) { res.status(400).json({ error: e.message }); }
});

module.exports = router;
