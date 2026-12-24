const express = require('express');
const { createTokenRouter } = require('./mcpTokens');
const User = require('../lib/models/user');
const { requireAuth } = require('../lib/auth');
const { validateObjectBody, assertValid, validatePreferredLanguages } = require('../lib/validation');
const { AppError } = require('../lib/errors');

function createSettingsRouter() {
  const router = express.Router();
  router.use(validateObjectBody);
  router.use('/settings', requireAuth);
  router.use('/settings/mcp-tokens', createTokenRouter());
  router.use('/settings/mcp-connections', require('./mcpOAuth').connectionRouter());

  router.put('/settings/display-name', (req, res) => {
    const { displayName } = req.body;
    if (typeof displayName !== 'string' || displayName.trim().length > 80 || /\p{Cc}/u.test(displayName)) {
      throw new AppError('Use a single line of up to 80 characters', 400);
    }
    const name = displayName.trim() || null;
    User.updateDisplayName(req.user.id, name);
    res.json({ ...req.user, displayName: name || req.user.username });
  });

  router.get('/settings/languages', (req, res) => {
    const user = User.getFullById(req.user.id);
    const languages = user?.preferred_languages ? user.preferred_languages.split(',').filter(Boolean) : [];
    res.json({ languages });
  });

  router.put('/settings/languages', (req, res) => {
    const languages = req.body.languages ?? [];
    assertValid(validatePreferredLanguages(languages));
    const value = languages.length > 0 ? languages.join(',') : null;
    User.updatePreferredLanguages(req.user.id, value);
    res.json({ success: true });
  });

  return router;
}

module.exports = { createSettingsRouter };
