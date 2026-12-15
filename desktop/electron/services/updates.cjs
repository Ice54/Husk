const RELEASE_API = 'https://api.github.com/repos/Ice54/Husk/releases/latest';

function parseVersion(value) {
  const text = String(value || '').trim().replace(/^v/i, '');
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(text);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  return (left.major - right.major) || (left.minor - right.minor) || (left.patch - right.patch);
}

async function checkForUpdates(options = {}) {
  const currentVersion = String(options.currentVersion || '0.0.0');
  const fetchImpl = options.fetchImpl || fetch;
  const url = options.url || RELEASE_API;
  try {
    const response = await fetchImpl(url, {
      headers: { 'User-Agent': 'Husk-Desktop', Accept: 'application/vnd.github+json' },
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
    });
    if (!response || !response.ok) {
      return { ok: false, currentVersion, error: `GitHub returned ${response ? response.status : 'no response'}.` };
    }
    const release = await response.json();
    const latestVersion = String((release && (release.tag_name || release.name)) || '').replace(/^v/i, '');
    if (!parseVersion(latestVersion)) return { ok: false, currentVersion, error: 'The latest release did not have a readable version.' };
    return {
      ok: true,
      currentVersion,
      latestVersion,
      updateAvailable: compareVersions(latestVersion, currentVersion) > 0,
      releaseUrl: String((release && release.html_url) || 'https://github.com/Ice54/Husk/releases'),
      releaseName: String((release && release.name) || `Husk ${latestVersion}`),
      notes: String((release && release.body) || '').slice(0, 4000),
      publishedAt: String((release && release.published_at) || ''),
    };
  } catch (error) {
    return { ok: false, currentVersion, error: error && error.message ? error.message : 'Could not check for updates.' };
  }
}

module.exports = { checkForUpdates, compareVersions, parseVersion, RELEASE_API };
