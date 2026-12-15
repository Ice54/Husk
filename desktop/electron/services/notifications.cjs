const fs = require('node:fs/promises');
const path = require('node:path');

// Persistent in-app notification list. Stored locally so scheduled/headless
// runs can record events that the UI shows the next time it opens.
function createNotificationsStore(directory, options = {}) {
  const file = path.join(directory, 'notifications.json');
  const max = options.max || 100;
  let cache = null;
  let counter = 0;

  async function load() {
    if (cache) return cache;
    try {
      const text = await fs.readFile(file, 'utf8');
      const parsed = JSON.parse(text);
      const entries = Array.isArray(parsed && parsed.entries) ? parsed.entries : [];
      cache = { version: 1, entries: entries.filter((entry) => entry && entry.id).slice(0, max) };
    } catch {
      cache = { version: 1, entries: [] };
    }
    return cache;
  }

  async function persist(data) {
    cache = data;
    await fs.mkdir(directory, { recursive: true });
    const temp = `${file}.tmp`;
    await fs.writeFile(temp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(temp, file);
  }

  return {
    file,
    async list() {
      const data = await load();
      return data.entries.slice();
    },
    async add(payload) {
      const data = await load();
      const entry = {
        id: `${Date.now()}-${++counter}`,
        kind: String((payload && payload.kind) || 'info'),
        title: String((payload && payload.title) || 'Husk').slice(0, 300),
        message: String((payload && payload.message) || '').slice(0, 2000),
        action: String((payload && payload.action) || ''),
        actionLabel: String((payload && payload.actionLabel) || '').slice(0, 120),
        meta: payload && payload.meta && typeof payload.meta === 'object' ? payload.meta : {},
        createdAt: (payload && payload.createdAt) || new Date().toISOString(),
        read: false,
      };
      data.entries.unshift(entry);
      if (data.entries.length > max) data.entries.length = max;
      await persist(data);
      return entry;
    },
    async has(kind, predicate) {
      const data = await load();
      return data.entries.some((entry) => entry.kind === kind && (!predicate || predicate(entry)));
    },
    async markRead(id) {
      const data = await load();
      let changed = false;
      for (const entry of data.entries) {
        if (entry.id === id && !entry.read) { entry.read = true; changed = true; }
      }
      if (changed) await persist(data);
      return data.entries.slice();
    },
    async markAllRead() {
      const data = await load();
      let changed = false;
      for (const entry of data.entries) {
        if (!entry.read) { entry.read = true; changed = true; }
      }
      if (changed) await persist(data);
      return data.entries.slice();
    },
    async clear() {
      await persist({ version: 1, entries: [] });
      return [];
    },
  };
}

module.exports = { createNotificationsStore };
