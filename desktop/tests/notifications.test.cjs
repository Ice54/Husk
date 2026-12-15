const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createNotificationsStore } = require('../electron/services/notifications.cjs');

test('notifications store adds, lists newest first, marks read, clears, and persists', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-notifications-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const store = createNotificationsStore(temp);
  assert.deepEqual(await store.list(), []);

  const first = await store.add({ kind: 'job', title: 'Backup complete', message: 'Copied 2 items' });
  const second = await store.add({ kind: 'admin', title: 'Administrator permission needed', message: 'Access denied', action: 'restart-admin', actionLabel: 'Restart as administrator' });
  const list = await store.list();
  assert.equal(list[0].id, second.id);
  assert.equal(list[1].id, first.id);
  assert.equal(list[0].read, false);
  assert.equal(list[0].action, 'restart-admin');
  assert.equal(await store.has('admin', (entry) => entry.meta && entry.meta.foo === 'bar'), false);

  const marked = await store.markRead(second.id);
  assert.equal(marked.find((entry) => entry.id === second.id).read, true);
  assert.equal(marked.find((entry) => entry.id === first.id).read, false);

  const allRead = await store.markAllRead();
  assert.ok(allRead.every((entry) => entry.read));

  const reloaded = await createNotificationsStore(temp).list();
  assert.equal(reloaded.length, 2);
  assert.ok(reloaded.every((entry) => entry.read));

  await store.clear();
  assert.deepEqual(await store.list(), []);
  assert.deepEqual(await createNotificationsStore(temp).list(), []);
});

test('notifications store caps the list and survives corrupt json', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'husk-notifications-cap-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  await fs.writeFile(path.join(temp, 'notifications.json'), 'not json', 'utf8');
  const store = createNotificationsStore(temp, { max: 3 });
  assert.deepEqual(await store.list(), []);
  await store.add({ kind: 'info', title: '1' });
  await store.add({ kind: 'info', title: '2' });
  await store.add({ kind: 'info', title: '3' });
  await store.add({ kind: 'info', title: '4' });
  const list = await store.list();
  assert.equal(list.length, 3);
  assert.equal(list[0].title, '4');
});
