const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { createServer } = require('node:net');

async function freePort() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));
  return port;
}

async function waitForServer(server, base, interval = 100) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null || server.signalCode) throw new Error('Fixture server exited before startup');
    try { if ((await fetch(base + '/api/auth/config')).ok) return; } catch { /* starting */ }
    await sleep(interval);
  }
  throw new Error('Fixture server did not start');
}

async function stop(server) {
  if (!server || server.exitCode !== null || server.signalCode) return;
  server.kill();
  await once(server, 'exit');
}

module.exports = { freePort, waitForServer, stop };
