const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { Schema } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, required: true });
const opts = { timestamps: true };

const Patient = mongoose.model('Patient', new Schema({
  name: { type: String, required: true, trim: true },
  age: Number, gender: String, phone: String, email: String,
  bloodGroup: String, address: String,
}, opts));

const Doctor = mongoose.model('Doctor', new Schema({
  name: { type: String, required: true, trim: true },
  specialization: String, phone: String, email: String,
  schedule: String, // e.g. "Mon-Fri 09:00-13:00"
}, opts));

const Staff = mongoose.model('Staff', new Schema({
  name: { type: String, required: true, trim: true },
  role: { type: String, required: true }, // Nurse, Pharmacist, ...
  phone: String, email: String, joinDate: Date,
}, opts));

const Appointment = mongoose.model('Appointment', new Schema({
  patient: ref('Patient'),
  doctor: ref('Doctor'),
  date: { type: Date, required: true },
  time: { type: String, required: true },
  reason: String,
  status: { type: String, enum: ['Scheduled', 'Completed', 'Cancelled'], default: 'Scheduled' },
}, opts));

const MedicalRecord = mongoose.model('MedicalRecord', new Schema({
  patient: ref('Patient'),
  doctor: ref('Doctor'),
  date: { type: Date, default: Date.now },
  diagnosis: { type: String, required: true },
  prescription: String,
  treatment: String,
}, opts));

const billSchema = new Schema({
  patient: ref('Patient'),
  items: [{ description: String, amount: { type: Number, min: 0, default: 0 } }],
  payments: [{ amount: Number, method: String, date: { type: Date, default: Date.now } }],
  total: { type: Number, default: 0 },
  paid: { type: Number, default: 0 },
  status: { type: String, enum: ['Unpaid', 'Partial', 'Paid'], default: 'Unpaid' },
}, opts);
billSchema.pre('validate', function (next) {
  this.total = this.items.reduce((s, i) => s + (i.amount || 0), 0);
  this.paid = this.payments.reduce((s, p) => s + (p.amount || 0), 0);
  this.status = this.total > 0 && this.paid >= this.total ? 'Paid' : this.paid > 0 ? 'Partial' : 'Unpaid';
  next();
});
const Bill = mongoose.model('Bill', billSchema);

const userSchema = new Schema({
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, minlength: 6 },
  role: { type: String, enum: ['admin', 'doctor', 'receptionist', 'patient'], required: true },
  name: String,
  refId: { type: Schema.Types.ObjectId }, // links doctor/patient users to their Doctor/Patient record
}, opts);
userSchema.pre('save', async function (next) {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 10);
  next();
});
userSchema.methods.check = function (pw) { return bcrypt.compare(pw, this.password); };
userSchema.set('toJSON', { transform: (_d, r) => { delete r.password; return r; } });
const User = mongoose.model('User', userSchema);

module.exports = { Patient, Doctor, Staff, Appointment, MedicalRecord, Bill, User };
