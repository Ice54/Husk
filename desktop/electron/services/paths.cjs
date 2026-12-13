const path = require('node:path');

// Windows profile folders used by the C# scanners (Core.cs / Emulators.cs / Clips.cs).
function defaultPaths() {
  const profile = process.env.USERPROFILE || '';
  const publicRoot = process.env.PUBLIC || 'C:\\Users\\Public';
  const roaming = process.env.APPDATA || '';
  return {
    profile,
    roaming,
    local: process.env.LOCALAPPDATA || '',
    documents: path.join(profile, 'Documents'),
    publicDocuments: path.join(publicRoot, 'Documents'),
    programData: process.env.ProgramData || 'C:\\ProgramData',
  };
}

module.exports = { defaultPaths };
