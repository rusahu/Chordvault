const test = require('node:test');
const assert = require('node:assert/strict');
const { db, user, serve } = require('./helpers/app');
const Song = require('../lib/models/song');
const User = require('../lib/models/user');

const meta = { title: 'Grace', artist: '', key: 'C', youtube_url: null, bpm: null, tags: null, language: 'en' };
const makeUser = (name) => Number(db.prepare('INSERT INTO users (username,password_hash) VALUES (?,?)').run(name, 'x').lastInsertRowid);
const pendingIds = () => Song.getPendingCorrections().map((c) => c.id);
test.after(() => db.close());

function fixture(suffix) {
  const owner = makeUser(`owner-${suffix}`), other = makeUser(`other-${suffix}`);
  const song = Number(Song.create(owner, meta, `[C]Song ${suffix}`, 'public', null).lastInsertRowid);
  const correction = Number(Song.createCorrection(other, song, meta, `[G]Fix ${suffix}`).lastInsertRowid);
  const version = Number(Song.createVersion(other, song, meta, `[D]Version ${suffix}`, 'public').lastInsertRowid);
  return { owner, other, song, correction, version };
}

test('deleting a song deletes its pending corrections and keeps its versions', () => {
  const f = fixture('delete');
  assert.equal(Song.delete(f.song, f.owner).changes, 1);
  assert.equal(pendingIds().includes(f.correction), false);
  assert.equal(Song.findById(f.correction), undefined);
  assert.ok(Song.findById(f.version));
});

test('an admin delete also deletes the pending corrections', () => {
  const f = fixture('admin');
  assert.equal(Song.delete(f.song).changes, 1);
  assert.equal(Song.findById(f.correction), undefined);
});

test('a delete by someone else removes nothing, corrections included', () => {
  const f = fixture('stranger');
  assert.equal(Song.delete(f.song, f.other).changes, 0);
  assert.ok(Song.findById(f.song));
  assert.ok(pendingIds().includes(f.correction));
});

test('deleting a user deletes pending corrections on their songs', () => {
  const f = fixture('user');
  User.delete(f.owner);
  assert.equal(Song.findById(f.correction), undefined);
  assert.ok(User.findById(f.other));
});

const { createSongsRouter } = require('../routes/songs');
const { createAdminRouter } = require('../routes/admin');
const { createOfflineRouter } = require('../routes/offline');

async function reviewFixture(t, prefix) {
  const request = await serve(t, app => {
    app.use('/api', createSongsRouter());
    app.use('/api', createAdminRouter());
    app.use('/api', createOfflineRouter());
  });
  const rootOwner = user(prefix + '-root'), alternateOwner = user(prefix + '-alt');
  const submitter = user(prefix + '-sub'), admin = user(prefix + '-admin', 'admin');
  const root = Number(Song.create(rootOwner.id, meta, '[C]Root', 'public', null).lastInsertRowid);
  const alternate = Number(Song.createVersion(alternateOwner.id, root, meta, '[D]Alternate', 'public').lastInsertRowid);
  const chart = '{title: Grace}\n[G]Corrected';
  const submit = async () => {
    const res = await request(`/api/songs/${alternate}/correction`, { ...submitter, method: 'POST', body: { content: chart } });
    assert.equal(res.status, 200);
    return (await res.json()).id;
  };
  const approve = (id, reviewer, target) => request(`/api/corrections/${id}/approve`, {
    ...reviewer, method: 'PUT', body: target === undefined ? undefined : { target_id: target },
  });
  return { request, rootOwner, alternateOwner, submitter, admin, root, alternate, chart, submit, approve };
}

test('review follows the exact submitted arrangement across queues, detail and download', async t => {
  const { request, rootOwner, alternateOwner, submitter, admin, root, alternate, chart, submit, approve } = await reviewFixture(t, 'exact');
  const id = await submit();
  assert.equal(Song.findById(id).parent_id, alternate);
  const queue = await (await request(`/api/songs/${alternate}/corrections`, alternateOwner)).json();
  assert.deepEqual(queue.map(c => [c.id, c.content, c.needs_target]), [[id, chart, false]]);
  assert.deepEqual(await (await request(`/api/songs/${root}/corrections`, rootOwner)).json(), []);
  assert.equal((await request(`/api/songs/${alternate}/corrections`, rootOwner)).status, 403);
  const summary = (await (await request('/api/admin/corrections', admin)).json()).find(c => c.id === id);
  assert.equal(summary.parent_id, alternate);
  assert.equal(summary.needs_target, false);
  for (const viewer of [alternateOwner, submitter, admin]) {
    const detail = await (await request(`/api/songs/${id}`, viewer)).json();
    assert.equal(detail.content, chart);
    assert.equal('needs_target' in detail || 'correction_target_verified' in detail, false);
  }
  assert.equal((await request(`/api/songs/${id}`, rootOwner)).status, 404);
  assert.equal((await approve(id, rootOwner)).status, 403);
  assert.equal((await approve(id, admin, root)).status, 409);
  assert.deepEqual(await (await approve(id, alternateOwner)).json(), { success: true, target_id: alternate });
  const snapshot = await (await request('/api/offline-library', alternateOwner)).json();
  assert.equal(snapshot.songs.find(s => s.id === root).content, '[C]Root');
  assert.equal(snapshot.songs.find(s => s.id === alternate).content, chart);
  assert.equal(snapshot.songs.find(s => s.id === id), undefined);
  const rejected = await submit();
  assert.equal((await request(`/api/corrections/${rejected}`, { ...rootOwner, method: 'DELETE' })).status, 403);
  assert.equal((await request(`/api/corrections/${rejected}`, { ...admin, method: 'DELETE' })).status, 200);
  assert.equal(Song.findById(root).content, '[C]Root');
  assert.equal(Song.findById(alternate).content, chart);
});

test('legacy approval requires a manageable, explicit target in the recorded family', async t => {
  const { request, rootOwner, alternateOwner, submitter, admin, root, alternate, chart, approve } = await reviewFixture(t, 'legacy');
  const id = Number(db.prepare("INSERT INTO songs (user_id,title,content,status,parent_id) VALUES (?,'Grace',?,'pending',?)").run(submitter.id, chart, root).lastInsertRowid);
  const unrelated = Number(Song.create(rootOwner.id, meta, '[C]Unrelated', 'public', null).lastInsertRowid);
  const queue = async reviewer => (await (await request(`/api/songs/${root}/corrections`, reviewer)).json())[0];
  assert.equal((await queue(rootOwner)).needs_target, true);
  assert.deepEqual((await queue(rootOwner)).targets.map(s => s.id), [root]);
  assert.deepEqual((await queue(admin)).targets.map(s => s.id), [root, alternate]);
  assert.equal((await approve(id, rootOwner)).status, 409);
  assert.equal((await approve(id, alternateOwner, alternate)).status, 403);
  assert.equal((await approve(id, rootOwner, alternate)).status, 403);
  assert.equal((await approve(id, admin, unrelated)).status, 409);
  assert.equal((await approve(id, admin, id)).status, 409);
  assert.equal(Song.findById(id).content, chart);
  assert.deepEqual(await (await approve(id, admin, alternate)).json(), { success: true, target_id: alternate });
  assert.equal(Song.findById(root).content, '[C]Root');
  assert.equal(Song.findById(alternate).content, chart);
});

test('deleting a target or its owner preserves corrections on surviving versions', () => {
  for (const removeOwner of [false, true]) {
    const f = fixture('survive-' + removeOwner);
    const otherFix = Number(Song.createCorrection(f.other, f.version, meta, '[A]Fix version').lastInsertRowid);
    if (removeOwner) User.delete(f.owner);
    else Song.delete(f.song, f.owner);
    assert.equal(Song.findById(f.correction), undefined);
    assert.equal(Song.findById(otherFix).parent_id, f.version);
    assert.equal(Song.findById(f.version).parent_id, null);
  }
});
