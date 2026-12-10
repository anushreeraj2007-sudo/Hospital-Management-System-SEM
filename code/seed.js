require('dotenv').config();
const mongoose = require('mongoose');
const M = require('./models');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  if (await M.User.countDocuments()) { console.log('Database already has users. Seed skipped.'); return process.exit(); }

  const doc = await M.Doctor.create({ name: 'Dr. Anita Rao', specialization: 'General Medicine', phone: '9876543210', email: 'anita@hms.com', schedule: 'Mon-Fri 09:00-13:00' });
  const pat = await M.Patient.create({ name: 'Ravi Kumar', age: 34, gender: 'Male', phone: '9123456780', bloodGroup: 'O+', address: 'Chennai' });
  await M.Staff.create({ name: 'Meena S', role: 'Nurse', phone: '9000000001', joinDate: new Date() });

  await M.User.create([
    { username: 'admin', password: 'admin123', role: 'admin', name: 'Administrator' },
    { username: 'doctor', password: 'doctor123', role: 'doctor', name: doc.name, refId: doc._id },
    { username: 'reception', password: 'reception123', role: 'receptionist', name: 'Front Desk' },
    { username: 'patient', password: 'patient123', role: 'patient', name: pat.name, refId: pat._id },
  ]);
  console.log('Seeded. Logins: admin/admin123, doctor/doctor123, reception/reception123, patient/patient123');
  process.exit();
})();
