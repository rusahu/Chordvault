const { limits } = require('../shared/public-constants.json');

const { ROLES, STATUS, VISIBILITY } = require('../shared/access.mjs');

// Better Auth refresh tokens and the MCP SDK require finite expiry timestamps.
const MCP_NO_EXPIRY = Date.UTC(9999, 0, 1);
const MCP_ACCESS_SECONDS = 3600;

const LIMITS = {
  ...limits,
  MAX_TITLE: 200,
  MAX_REORDER: 1000,
  MAX_YOUTUBE_URL: 500,
  USERNAME_MIN: 3,
  USERNAME_MAX: 50,
  // bcrypt reads only 72 bytes but bcryptjs allocates for the whole string
  PASSWORD_MAX: 256,
  MAX_BODY_JSON: '26mb',
};

const SETTING_KEYS = { ALLOW_REGISTRATION: 'allow_registration', SONG_TAGS: 'song_tags' };

module.exports = {
  ROLES,
  STATUS,
  VISIBILITY,
  LIMITS,
  MCP_NO_EXPIRY,
  MCP_ACCESS_SECONDS,
  SETTING_KEYS,
};
