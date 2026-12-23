const { z } = require('zod');
const { AppError } = require('../errors');
const { LIMITS } = require('../constants');

const id = z.int().positive();
const visibility = z.enum(['public','private']).optional();
const edit = { expected_revision: z.string().min(1).max(128) };
const page = { page: id.max(100000000).default(1), limit: id.max(50).default(20) };
const search = { ...page, source: z.enum(['mine', 'public']).default('mine'), q: z.string().max(500).optional() };
const content = z.string().max(LIMITS.MAX_CONTENT).refine(value => !!value.trim());
const entry = { song_id: id, target_key: z.string().max(12).nullable().optional() };

function changedFields(input, fields) {
  const keys = fields.filter(key => key in input);
  if (!keys.length) throw new AppError('Supply at least one field to edit', 400, 'EMPTY_PATCH');
  return keys;
}

function changes(before, after, keys) {
  return Object.fromEntries(keys.filter(key => before[key] !== after[key])
    .map(key => [key, { before: before[key], after: after[key] }]));
}

module.exports = { id, visibility, edit, page, search, content, entry, changedFields, changes };
