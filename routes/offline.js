const express = require('express');
const { requireAuth } = require('../lib/auth');
const Offline = require('../lib/models/offline');

function createOfflineRouter(buildSnapshot) {
  const router = express.Router();
  const readSnapshot = Offline.createSnapshotReader(buildSnapshot);
  router.get('/offline-library', requireAuth, (req, res) => {
    const { body, etag } = readSnapshot(req.user, req.get('if-none-match'));
    res.set({ ETag: etag, 'Cache-Control': 'private, no-store', Vary: 'Cookie, X-ChordVault-Session' });
    if (body === undefined) return res.status(304).end();
    res.type('json').send(body);
  });
  return router;
}

module.exports = { createOfflineRouter };
