const { limits, DEFAULT_GEMINI_MODEL } = require('../shared/public-constants.json');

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
  GEMINI_KEY_MIN: 20,
  GEMINI_KEY_MAX: 100,
  MAX_OCR_IMAGE: 18 * 1024 * 1024,
  MAX_REFINE_MESSAGE: 2000,
  MAX_REFINE_TURNS: 20,
  // base64 of MAX_OCR_IMAGE (24 MiB) plus refine history
  MAX_BODY_JSON: '26mb',
};

const GEMINI_MODELS = [
  { id: DEFAULT_GEMINI_MODEL, label: 'Gemini 4 Hydrogen' },
  { id: 'gemini-3.8-flash', label: 'Flash 3.8' },
  { id: 'gemini-3.6-flash', label: 'Flash 3.6' },
  { id: 'gemini-3.5-flash-lite', label: 'Flash 3.5 Lite' },
];

const SETTING_KEYS = { ALLOW_REGISTRATION: 'allow_registration', SONG_TAGS: 'song_tags' };

const isValidGeminiModel = (id) => GEMINI_MODELS.some((m) => m.id === id);

// Falls back to the default so a preference stored before a model was delisted
// resolves to something live instead of 404ing against the Gemini API.
const resolveGeminiModel = (...candidates) => candidates.find(isValidGeminiModel) || DEFAULT_GEMINI_MODEL;

module.exports = {
  ROLES,
  STATUS,
  VISIBILITY,
  LIMITS,
  MCP_NO_EXPIRY,
  MCP_ACCESS_SECONDS,
  SETTING_KEYS,
  GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  isValidGeminiModel,
  resolveGeminiModel,
};
