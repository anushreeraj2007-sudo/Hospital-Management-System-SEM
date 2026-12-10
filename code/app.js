/* ---------- State & helpers ---------- */
let token = localStorage.getItem('token');
let user = JSON.parse(localStorage.getItem('user') || 'null');
const cache = {};
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && token) logout();
  if (!r.ok) throw new Error(d.error || 'Request failed.');
  return d;
}

/* ---------- Entity configuration (drives tables and forms) ---------- */
const ALL = ['admin', 'doctor', 'receptionist', 'patient'];
const STAFF = ['admin', 'receptionist'];
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const E = {
  patients: {
    title: 'Patients', roles: ALL, write: STAFF,
    cols: ['name', 'age', 'gender', 'phone', 'bloodGroup', 'address'],
    fields: [
      { k: 'name', l: 'Full name', req: 1 }, { k: 'age', l: 'Age', t: 'number' },
      { k: 'gender', l: 'Gender', t: 'select', o: ['Male', 'Female', 'Other'] },
      { k: 'phone', l: 'Phone' }, { k: 'email', l: 'Email', t: 'email' },
      { k: 'bloodGroup', l: 'Blood group', t: 'select', o: BLOOD }, { k: 'address', l: 'Address', t: 'textarea' },
    ],
  },
  doctors: {
    title: 'Doctors', roles: ALL, write: ['admin'],
    cols: ['name', 'specialization', 'phone', 'email', 'schedule'],
    fields: [
      { k: 'name', l: 'Full name', req: 1 }, { k: 'specialization', l: 'Specialization' },
      { k: 'phone', l: 'Phone' }, { k: 'email', l: 'Email', t: 'email' },
      { k: 'schedule', l: 'Schedule', hint: 'e.g. Mon-Fri 09:00-13:00' },
    ],
  },
  appointments: {
    title: 'Appointments', roles: ALL, create: [...STAFF, 'patient'], update: [...STAFF, 'doctor'], remove: STAFF,
    cols: ['patient', 'doctor', 'date', 'time', 'reason', 'status'],
    fields: [
      { k: 'patient', l: 'Patient', t: 'ref', ref: 'patients', req: 1, hideFor: ['patient'] },
      { k: 'doctor', l: 'Doctor', t: 'ref', ref: 'doctors', req: 1 },
      { k: 'date', l: 'Date', t: 'date', req: 1 }, { k: 'time', l: 'Time', t: 'time', req: 1 },
      { k: 'reason', l: 'Reason for visit' },
      { k: 'status', l: 'Status', t: 'select', o: ['Scheduled', 'Completed', 'Cancelled'], hideFor: ['patient'], noBlank: 1 },
    ],
  },
  records: {
    title: 'Medical Records', roles: ALL, write: ['admin', 'doctor'],
    cols: ['patient', 'doctor', 'date', 'diagnosis', 'prescription', 'treatment'],
    fields: [
      { k: 'patient', l: 'Patient', t: 'ref', ref: 'patients', req: 1 },
      { k: 'doctor', l: 'Doctor', t: 'ref', ref: 'doctors', req: 1 },
      { k: 'date', l: 'Date', t: 'date' }, { k: 'diagnosis', l: 'Diagnosis', req: 1 },
      { k: 'prescription', l: 'Prescription', t: 'textarea' }, { k: 'treatment', l: 'Treatment details', t: 'textarea' },
    ],
  },
  bills: {
    title: 'Billing', roles: ['admin', 'receptionist', 'patient'], write: STAFF, pay: STAFF,
    cols: ['patient', 'items', 'total', 'paid', 'status'],
    fields: [
      { k: 'patient', l: 'Patient', t: 'ref', ref: 'patients', req: 1 },
      { k: 'items', l: 'Bill items', t: 'items', hint: 'One per line as  description:amount  (e.g. Consultation:500)' },
    ],
  },
  staff: {
    title: 'Staff', roles: STAFF, write: ['admin'],
    cols: ['name', 'role', 'phone', 'email', 'joinDate'],
    fields: [
      { k: 'name', l: 'Full name', req: 1 }, { k: 'role', l: 'Role', req: 1, hint: 'Nurse, Pharmacist, Lab technician...' },
      { k: 'phone', l: 'Phone' }, { k: 'email', l: 'Email', t: 'email' }, { k: 'joinDate', l: 'Join date', t: 'date' },
    ],
  },
  users: {
    title: 'Users', roles: ['admin'], write: ['admin'],
    cols: ['username', 'name', 'role', 'refId'],
    fields: [
      { k: 'username', l: 'Username', req: 1 }, { k: 'name', l: 'Display name' },
      { k: 'password', l: 'Password', t: 'password', hint: 'Minimum 6 characters. Leave blank to keep the current password.' },
      { k: 'role', l: 'Role', t: 'select', o: ALL, req: 1, noBlank: 1 },
      { k: 'refId', l: 'Linked record ID', hint: 'For doctor and patient logins, paste the _id of their Doctor/Patient record.' },
    ],
  },
};
const can = (e, action) => (e[action] || e.write || []).includes(user.role);

/* ---------- Auth (FR1, FR10) ---------- */
let registering = false;
$('#authSwitch').onclick = (ev) => {
  ev.preventDefault();
  registering = !registering;
  $('#regFields').hidden = !registering;
  $('#authBtn').textContent = registering ? 'Create account' : 'Log in';
  $('#authSub').textContent = registering ? 'Register as a patient.' : 'Log in to continue.';
  $('#authSwitch').textContent = registering ? 'Already registered? Log in' : 'New patient? Create an account';
};
$('#authForm').onsubmit = async (ev) => {
  ev.preventDefault();
  const body = Object.fromEntries(new FormData(ev.target));
  try {
    const r = await fetch('/api/auth/' + (registering ? 'register' : 'login'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    token = d.token; user = d.user;
    localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user));
    ev.target.reset();
    start();
  } catch (e) { alert(e.message); }
};
function logout() {
  token = null; user = null; localStorage.clear();
  $('#app').hidden = true; $('#auth').hidden = false;
}
$('#logout').onclick = logout;

/* ---------- Shell & routing ---------- */
function start() {
  if (!token || !user) return logout();
  $('#auth').hidden = true; $('#app').hidden = false;
  $('#who').textContent = `${user.name} (${user.role})`;
  const keys = Object.keys(E).filter((k) => E[k].roles.includes(user.role));
  $('#menu').innerHTML = `<a href="#dashboard" data-k="dashboard">Dashboard</a>` +
    keys.map((k) => `<a href="#${k}" data-k="${k}">${E[k].title}</a>`).join('');
  route();
}
window.onhashchange = () => token && route();
function route() {
  const k = location.hash.slice(1) || 'dashboard';
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('on', a.dataset.k === k));
  if (k === 'dashboard') return dashboard();
  if (E[k] && E[k].roles.includes(user.role)) return list(k);
  location.hash = 'dashboard';
}

/* ---------- Dashboard & reports (FR8) ---------- */
async function dashboard() {
  const main = $('#main');
  main.innerHTML = `<div class="head"><h2>Welcome, ${esc(user.name)}</h2></div>`;
  try {
    if (!STAFF.includes(user.role)) {
      const ap = await api('/appointments');
      const up = ap.filter((a) => a.status === 'Scheduled').length;
      main.innerHTML += `<div class="stats"><div class="stat"><b>${up}</b><span>Upcoming appointments</span></div>
        <div class="stat"><b>${ap.length}</b><span>Total appointments</span></div></div>`;
      return;
    }
    const s = await api('/reports/summary');
    const st = s.byStatus;
    main.innerHTML = `<div class="head"><h2>Hospital report</h2><button class="btn" onclick="window.print()">Print report</button></div>
      <div class="stats">
        <div class="stat"><b>${s.patients}</b><span>Patients</span></div>
        <div class="stat"><b>${s.doctors}</b><span>Doctors</span></div>
        <div class="stat"><b>${s.staff}</b><span>Staff members</span></div>
        <div class="stat"><b>${s.today}</b><span>Appointments today</span></div></div>
      <h3>Appointments</h3>
      <div class="stats">
        <div class="stat"><b>${s.appointments}</b><span>Total</span></div>
        <div class="stat"><b>${st.Scheduled || 0}</b><span>Scheduled</span></div>
        <div class="stat"><b>${st.Completed || 0}</b><span>Completed</span></div>
        <div class="stat warn"><b>${st.Cancelled || 0}</b><span>Cancelled</span></div></div>
      <h3>Billing</h3>
      <div class="stats">
        <div class="stat"><b>${s.billed.toLocaleString()}</b><span>Total billed</span></div>
        <div class="stat"><b>${s.collected.toLocaleString()}</b><span>Collected</span></div>
        <div class="stat warn"><b>${s.outstanding.toLocaleString()}</b><span>Outstanding</span></div></div>`;
  } catch (e) { main.innerHTML += `<p class="empty">${esc(e.message)}</p>`; }
}

/* ---------- List + search (FR9) ---------- */
const show = (r, k) => {
  const v = r[k];
  if (v == null) return '';
  if (k === 'items') return esc(v.map((i) => `${i.description} (${i.amount})`).join(', '));
  if (Array.isArray(v)) return v.length;
  if (typeof v === 'object') return esc(v.name || '');
  if (k === 'date' || k === 'joinDate') return esc(String(v).slice(0, 10));
  if (k === 'status') return `<span class="tag ${esc(v)}">${esc(v)}</span>`;
  return esc(v);
};
const label = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function list(k) {
  const e = E[k];
  $('#main').innerHTML = `<div class="head"><h2>${e.title}</h2><div class="tools">
      <input id="q" type="search" placeholder="Search ${e.title.toLowerCase()}">
      ${can(e, 'create') ? `<button class="btn" id="add">Add new</button>` : ''}</div></div>
    <div class="panel" id="tbl"></div>`;
  let timer;
  $('#q').oninput = () => { clearTimeout(timer); timer = setTimeout(() => load(k), 250); };
  if ($('#add')) $('#add').onclick = () => form(k);
  load(k);
}

async function load(k) {
  const e = E[k], q = $('#q') ? $('#q').value : '';
  try {
    const rows = cache[k] = await api(`/${k}?q=${encodeURIComponent(q)}`);
    if (!rows.length) return $('#tbl').innerHTML = `<div class="empty">${q ? 'No matches. Try different search terms.' : 'Nothing here yet.'}</div>`;
    $('#tbl').innerHTML = `<table><thead><tr>${e.cols.map((c) => `<th>${label(c)}</th>`).join('')}<th></th></tr></thead><tbody>` +
      rows.map((r) => `<tr>${e.cols.map((c) => `<td>${show(r, c)}</td>`).join('')}<td class="act">
        ${e.pay && can(e, 'pay') && r.status !== 'Paid' ? `<button class="btn sm" onclick="pay('${r._id}')">Record payment</button>` : ''}
        ${can(e, 'update') ? `<button class="btn sm ghost" onclick="form('${k}','${r._id}')">Edit</button>` : ''}
        ${can(e, 'remove') ? `<button class="btn sm danger" onclick="del('${k}','${r._id}')">Delete</button>` : ''}</td></tr>`).join('') +
      `</tbody></table>`;
  } catch (err) { $('#tbl').innerHTML = `<div class="empty">${esc(err.message)}</div>`; }
}

/* ---------- Add / edit form ---------- */
async function form(k, id) {
  const e = E[k], row = id ? cache[k].find((r) => r._id === id) : {};
  const fields = e.fields.filter((f) => !(f.hideFor || []).includes(user.role));
  let html = `<h3>${id ? 'Edit' : 'Add'} ${e.title.toLowerCase()}</h3>`;
  for (const f of fields) {
    let v = row[f.k];
    if (v && typeof v === 'object' && !Array.isArray(v)) v = v._id;
    if (f.t === 'date' && v) v = String(v).slice(0, 10);
    if (f.t === 'items') v = (row.items || []).map((i) => `${i.description}:${i.amount}`).join('\n');
    if (f.t === 'password') v = '';
    v = v ?? '';
    const req = f.req && !(f.t === 'password' && id) ? 'required' : '';
    let input;
    if (f.t === 'select' || f.t === 'ref') {
      let opts = f.o ? f.o.map((o) => [o, o]) : (await api('/' + f.ref)).map((r) => [r._id, r.name]);
      input = `<select name="${f.k}" ${req}>${f.noBlank ? '' : '<option value="">Select</option>'}` +
        opts.map(([val, txt]) => `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(txt)}</option>`).join('') + `</select>`;
    } else if (f.t === 'textarea' || f.t === 'items') {
      input = `<textarea name="${f.k}" ${req}>${esc(v)}</textarea>`;
    } else {
      input = `<input name="${f.k}" type="${f.t || 'text'}" value="${esc(v)}" ${req} ${f.t === 'password' ? 'autocomplete="new-password"' : ''}>`;
    }
    html += `<label>${f.l}${input}${f.hint ? `<span class="hint">${f.hint}</span>` : ''}</label>`;
  }
  html += `<div class="actions"><button type="button" class="btn ghost" id="cancel">Cancel</button><button class="btn">Save</button></div>`;
  const m = $('#modalForm'); m.innerHTML = html; $('#modal').hidden = false;
  $('#cancel').onclick = () => $('#modal').hidden = true;
  m.onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(m)), body = {};
    for (const f of fields) {
      let val = fd[f.k];
      if (val === undefined) continue;
      if (f.t === 'number') val = val === '' ? null : Number(val);
      if (f.t === 'items') val = val.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => {
        const i = s.lastIndexOf(':');
        return i < 0 ? { description: s, amount: 0 } : { description: s.slice(0, i).trim(), amount: Number(s.slice(i + 1)) || 0 };
      });
      if (f.k === 'password' && !val && id) continue;
      if (f.k === 'refId' && !val) val = null;
      body[f.k] = val;
    }
    try {
      await api(id ? `/${k}/${id}` : `/${k}`, id ? 'PUT' : 'POST', body);
      $('#modal').hidden = true; load(k);
    } catch (err) { alert(err.message); }
  };
}

async function del(k, id) {
  if (!confirm('Delete this record? This cannot be undone.')) return;
  try { await api(`/${k}/${id}`, 'DELETE'); load(k); } catch (e) { alert(e.message); }
}

async function pay(id) {
  const amount = prompt('Payment amount');
  if (!amount) return;
  const method = prompt('Payment method (Cash, Card, UPI)', 'Cash');
  try { await api(`/bills/${id}/pay`, 'POST', { amount: Number(amount), method }); load('bills'); } catch (e) { alert(e.message); }
}

$('#modal').onclick = (ev) => { if (ev.target.id === 'modal') $('#modal').hidden = true; };
start();
