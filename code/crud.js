const express = require('express');
const { allow } = require('../middleware/auth');

/**
 * Generic CRUD router with role-based access.
 * o.read / o.create / o.update / o.remove  -> allowed roles (o.write is the default for the last three)
 * o.own      -> { role: field } restricts a role to its own records (e.g. patient -> 'patient')
 * o.search   -> text fields searched by ?q=      o.searchRefs -> [[field, Model]] searched by name
 * o.before   -> async (req) hook run before create
 */
module.exports = (Model, o) => {
  const r = express.Router();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  r.get('/', allow(...o.read), async (req, res) => {
    try {
      const f = {};
      const ownField = o.own && o.own[req.user.role];
      if (ownField) f[ownField] = req.user.refId;
      if (req.query.q) { // FR9: search
        const rx = new RegExp(esc(req.query.q), 'i');
        const or = (o.search || []).map((k) => ({ [k]: rx }));
        for (const [field, Ref] of o.searchRefs || []) or.push({ [field]: { $in: await Ref.find({ name: rx }).distinct('_id') } });
        if (or.length) f.$or = or;
      }
      let q = Model.find(f).sort('-createdAt');
      if (o.populate) q = q.populate(o.populate);
      res.json(await q);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  r.post('/', allow(...(o.create || o.write)), async (req, res) => {
    try {
      if (o.before) await o.before(req);
      const d = await Model.create(req.body);
      res.status(201).json(o.populate ? await d.populate(o.populate) : d);
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  r.put('/:id', allow(...(o.update || o.write)), async (req, res) => {
    try {
      const d = await Model.findById(req.params.id);
      if (!d) return res.status(404).json({ error: 'Record not found.' });
      d.set(req.body);
      await d.save();
      res.json(o.populate ? await d.populate(o.populate) : d);
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  r.delete('/:id', allow(...(o.remove || o.write)), async (req, res) => {
    try {
      const d = await Model.findByIdAndDelete(req.params.id);
      if (!d) return res.status(404).json({ error: 'Record not found.' });
      res.json({ ok: true });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  return r;
};
