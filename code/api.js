const router = require('express').Router();
const { auth, allow } = require('../middleware/auth');
const M = require('../models');
const crud = require('./crud');

const [A, D, R, P] = ['admin', 'doctor', 'receptionist', 'patient'];
router.use(auth);

// FR2 Patients
router.use('/patients', crud(M.Patient, {
  read: [A, D, R, P], write: [A, R], own: { [P]: '_id' }, search: ['name', 'phone', 'email'],
}));

// FR3 Doctors
router.use('/doctors', crud(M.Doctor, {
  read: [A, D, R, P], write: [A], search: ['name', 'specialization', 'phone'],
}));

// FR7 Staff
router.use('/staff', crud(M.Staff, { read: [A, R], write: [A], search: ['name', 'role', 'phone'] }));

// Users (admin manages logins)
router.use('/users', crud(M.User, { read: [A], write: [A], search: ['username', 'name', 'role'] }));

// FR4 Appointments (patients can book; staff schedule/update/cancel)
router.use('/appointments', crud(M.Appointment, {
  read: [A, D, R, P], create: [A, R, P], update: [A, R, D], remove: [A, R],
  own: { [P]: 'patient', [D]: 'doctor' }, populate: 'patient doctor',
  search: ['reason', 'status'], searchRefs: [['patient', M.Patient], ['doctor', M.Doctor]],
  before: async (req) => {
    if (req.user.role === P) { req.body.patient = req.user.refId; req.body.status = 'Scheduled'; }
    const clash = await M.Appointment.findOne({
      doctor: req.body.doctor, date: new Date(req.body.date), time: req.body.time, status: { $ne: 'Cancelled' },
    });
    if (clash) throw new Error('The doctor is already booked at that date and time.');
  },
}));

// FR5 Medical records
router.use('/records', crud(M.MedicalRecord, {
  read: [A, D, R, P], write: [A, D], own: { [P]: 'patient' }, populate: 'patient doctor',
  search: ['diagnosis', 'prescription', 'treatment'], searchRefs: [['patient', M.Patient], ['doctor', M.Doctor]],
}));

// FR6 Billing & payments
router.post('/bills/:id/pay', allow(A, R), async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    if (!(amount > 0)) return res.status(400).json({ error: 'Enter a payment amount greater than 0.' });
    const b = await M.Bill.findById(req.params.id);
    if (!b) return res.status(404).json({ error: 'Bill not found.' });
    if (b.paid + amount > b.total) return res.status(400).json({ error: `Payment exceeds the balance of ${b.total - b.paid}.` });
    b.payments.push({ amount, method: req.body.method || 'Cash' });
    await b.save();
    res.json(await b.populate('patient'));
  } catch (e) { res.status(400).json({ error: e.message }); }
});
router.use('/bills', crud(M.Bill, {
  read: [A, R, P], write: [A, R], own: { [P]: 'patient' }, populate: 'patient',
  search: ['status'], searchRefs: [['patient', M.Patient]],
}));

// FR8 Reports
router.get('/reports/summary', allow(A, R), async (_req, res) => {
  try {
    const day = new Date(new Date().toISOString().slice(0, 10));
    const next = new Date(day.getTime() + 864e5);
    const [patients, doctors, staff, appointments, today, byStatus, bills] = await Promise.all([
      M.Patient.countDocuments(), M.Doctor.countDocuments(), M.Staff.countDocuments(),
      M.Appointment.countDocuments(), M.Appointment.countDocuments({ date: { $gte: day, $lt: next } }),
      M.Appointment.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      M.Bill.aggregate([{ $group: { _id: null, billed: { $sum: '$total' }, collected: { $sum: '$paid' } } }]),
    ]);
    const b = bills[0] || { billed: 0, collected: 0 };
    res.json({
      patients, doctors, staff, appointments, today,
      byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.n])),
      billed: b.billed, collected: b.collected, outstanding: b.billed - b.collected,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
