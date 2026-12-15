const test = require('node:test');
const assert = require('node:assert/strict');
const { parseVersion, compareVersions, checkForUpdates, RELEASE_API } = require('../electron/services/updates.cjs');

test('parseVersion and compareVersions handle v-prefixed semver', () => {
  assert.deepEqual(parseVersion('v1.2.3'), { major: 1, minor: 2, patch: 3 });
  assert.deepEqual(parseVersion('0.3.0-beta.1'), { major: 0, minor: 3, patch: 0 });
  assert.equal(parseVersion('nonsense'), null);
  assert.ok(compareVersions('0.4.0', '0.3.9') > 0);
  assert.ok(compareVersions('1.0.0', '1.0.0') === 0);
  assert.ok(compareVersions('v0.2.0', '0.3.0') < 0);
});

test('checkForUpdates compares the latest GitHub release with current version', async () => {
  const fakeFetch = async (url) => {
    assert.equal(url, RELEASE_API);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'v0.3.1',
        html_url: 'https://github.com/Ice54/Husk/releases/tag/v0.3.1',
        name: 'Husk 0.3.1',
        body: 'Fixes',
        published_at: '2026-01-01T00:00:00Z',
      }),
    };
  };
  const result = await checkForUpdates({ currentVersion: '0.3.0', fetchImpl: fakeFetch });
  assert.equal(result.ok, true);
  assert.equal(result.latestVersion, '0.3.1');
  assert.equal(result.updateAvailable, true);
  assert.equal(result.releaseUrl, 'https://github.com/Ice54/Husk/releases/tag/v0.3.1');
});

test('checkForUpdates reports up-to-date and errors cleanly', async () => {
  const current = await checkForUpdates({
    currentVersion: '0.3.1',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'v0.3.1', html_url: 'https://example.test' }) }),
  });
  assert.equal(current.ok, true);
  assert.equal(current.updateAvailable, false);

  const httpError = await checkForUpdates({
    currentVersion: '0.3.0',
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
  });
  assert.equal(httpError.ok, false);
  assert.match(httpError.error, /503/);

  const thrown = await checkForUpdates({
    currentVersion: '0.3.0',
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(thrown.ok, false);
  assert.match(thrown.error, /offline/);

  const badVersion = await checkForUpdates({
    currentVersion: '0.3.0',
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ tag_name: 'latest' }) }),
  });
  assert.equal(badVersion.ok, false);
});
