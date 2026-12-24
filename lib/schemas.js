const { z } = require('zod');
const { LIMITS, VISIBILITY } = require('./constants');

const eventDate = z.iso.date();
const setlistName = z.string().trim().min(1).max(LIMITS.MAX_SETLIST_NAME);
const visibility = z.enum(VISIBILITY).optional();
const contentOverride = z.string().max(LIMITS.MAX_CONTENT).nullish();

module.exports = { eventDate, setlistName, visibility, contentOverride };
