const { z } = require('zod');
const { LIMITS, VISIBILITY } = require('./constants');

const eventDate = z.iso.date({ error: 'Invalid date (use YYYY-MM-DD)' });
const setlistName = z.string({ error: 'Name is required' }).trim().min(1, 'Name is required')
  .max(LIMITS.MAX_SETLIST_NAME, `Name too long (max ${LIMITS.MAX_SETLIST_NAME} characters)`);
const visibility = z.enum(VISIBILITY, { error: 'Visibility must be "public" or "private"' }).optional();
const contentOverride = z.string({ error: 'Content override must be a string or null' })
  .max(LIMITS.MAX_CONTENT, `Content override too large (max ${LIMITS.MAX_CONTENT / 1000}KB)`).nullish();

module.exports = { eventDate, setlistName, visibility, contentOverride };
