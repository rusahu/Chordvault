const { createAuthRouter } = require('./auth');
const { createSongsRouter } = require('./songs');
const { createSetlistsRouter } = require('./setlists');
const { createAdminRouter } = require('./admin');
const { createSettingsRouter } = require('./settings');
const { createOfflineRouter } = require('./offline');

function mountApiRoutes(app) {
  app.use('/api/auth', createAuthRouter());
  app.use('/api', createSongsRouter());
  app.use('/api', createSetlistsRouter());
  app.use('/api', createAdminRouter());
  app.use('/api', createSettingsRouter());
  app.use('/api', createOfflineRouter());
}

module.exports = { mountApiRoutes };
