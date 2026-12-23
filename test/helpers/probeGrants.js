const { createGrants } = require('../../lib/mcp/grants');

function createProbeGrants(db) {
  return {
    ...createGrants(db),
    expire: (member, client) => db.prepare('UPDATE mcp_grants SET deadline = 0 WHERE member = ? AND client = ?').run(member, client),
  };
}

module.exports = { createProbeGrants };
