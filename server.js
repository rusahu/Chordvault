if (require.main === module) require('dotenv').config();
const express = require('express');
const path = require('path');
const { db } = require('./lib/db');
const { createApp } = require('./lib/app');
const { createApiRateLimiter } = require('./lib/rateLimiter');
const { createAuthRouter } = require('./routes/auth');
const { createSongsRouter } = require('./routes/songs');
const { createSetlistsRouter } = require('./routes/setlists');
const { createAdminRouter } = require('./routes/admin');
const { createSettingsRouter } = require('./routes/settings');
const { createOfflineRouter } = require('./routes/offline');

if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET environment variable is required. Set it in your .env file.');
  process.exit(1);
}

const { createAccounts, mountAccounts } = require('./lib/accounts');

async function createApplication(config) {
  const accounts = await createAccounts(config);
  const mountOAuth = await require('./routes/mcpOAuth').mountOAuth(accounts);
  let mcp;
  const app = createApp(app => {
    app.use(express.static(path.join(__dirname, 'public')));
    app.use('/api/auth', createAuthRouter());
    app.use('/api', createSongsRouter());
    app.use('/api', createSetlistsRouter());
    app.use('/api', createAdminRouter());
    app.use('/api', createSettingsRouter());
    app.use('/api', createOfflineRouter());
  }, app => {
    mountOAuth(app);
    app.use('/api', createApiRateLimiter());
    mountAccounts(app, accounts);
    mcp = require('./routes/mcp').mountMcp(app, accounts);
  });
  return { app, mcp };
}

async function start() {
  const { app, mcp } = await createApplication();
  const port = process.env.PORT || 3100;
  const server = app.listen(port, process.env.BIND_HOST, () => console.log(`ChordVault running on port ${port}`));
  server.on('close', () => { void mcp?.close(); });
  process.on('SIGTERM', () => gracefulShutdown(server, 'SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown(server, 'SIGINT'));
}

let shuttingDown = false;
function gracefulShutdown(server, signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);
  const forceExit = setTimeout(() => { db.close(); process.exit(1); }, 5000);
  server.close(() => {
    clearTimeout(forceExit);
    db.close();
    process.exit(0);
  });
}

module.exports = { createApplication };

if (require.main === module) start().catch(error => {
  console.error('Unable to start ChordVault:', error.message);
  db.close();
  process.exitCode = 1;
});
