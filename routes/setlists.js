const express = require('express');
const { requireAuth, optionalAuth } = require('../lib/auth');
const { validateListQuery, validateObjectBody, setlistListOptions } = require('../lib/validation');
const { requireChanged } = require('../lib/errors');
const Setlist = require('../lib/models/setlist');
const { requireSetlistId, getSetlist, createSetlist, updateSetlist, addEntry, updateEntry, removeEntry, reorderEntries } = require('../lib/setlistOperations');

function createSetlistsRouter() {
  const router = express.Router();
  router.use(validateObjectBody);

  router.get('/setlists', requireAuth, validateListQuery, (req, res) => {
    res.json(Setlist.listForUser(req.user.id, setlistListOptions(req.query)));
  });

  router.post('/setlists', requireAuth, (req, res) => {
    res.json(createSetlist(req.user, req.body));
  });

  router.get('/setlists/public', validateListQuery, (req, res) => {
    res.json(Setlist.listPublic(setlistListOptions(req.query)));
  });

  router.get('/setlists/public/:id', optionalAuth, (req, res) => {
    res.json(getSetlist(req.user, req.params.id, 'public'));
  });

  router.get('/setlists/:id', requireAuth, (req, res) => {
    res.json(getSetlist(req.user, req.params.id));
  });

  router.put('/setlists/:id', requireAuth, (req, res) => {
    res.json(updateSetlist(req.user, req.params.id, req.body));
  });

  router.delete('/setlists/:id', requireAuth, (req, res) => {
    const id = requireSetlistId(req.params.id);
    requireChanged(Setlist.delete(id, req.user.id), 'Setlist not found');
    res.json({ success: true });
  });

  router.post('/setlists/:id/songs', requireAuth, (req, res) => {
    res.json(addEntry(req.user, req.params.id, req.body));
  });

  router.put('/setlists/:setlistId/entries/:entryId', requireAuth, (req, res) => {
    res.json(updateEntry(req.user, req.params.setlistId, req.params.entryId, req.body));
  });

  router.delete('/setlists/:setlistId/entries/:entryId', requireAuth, (req, res) => {
    res.json(removeEntry(req.user, req.params.setlistId, req.params.entryId));
  });

  router.put('/setlists/:id/reorder', requireAuth, (req, res) => {
    res.json(reorderEntries(req.user, req.params.id, req.body));
  });

  return router;
}

module.exports = { createSetlistsRouter };
