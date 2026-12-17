const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { createZip, crc32 } = require('../electron/services/zip.cjs');

function readZip(buffer) {
  const entries = {};
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const flags = buffer.readUInt16LE(offset + 6);
    const method = buffer.readUInt16LE(offset + 8);
    const crc = buffer.readUInt32LE(offset + 14);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const dataStart = offset + 30 + nameLength + extraLength;
    const payload = buffer.subarray(dataStart, dataStart + compressedSize);
    const data = method === 8 ? zlib.inflateRawSync(payload) : Buffer.from(payload);
    entries[name] = { flags, method, crc, compressedSize, uncompressedSize, data, actualCrc: crc32(data) };
    offset = dataStart + compressedSize;
  }
  assert.equal(buffer.readUInt32LE(offset), 0x02014b50, 'central directory signature');
  assert.equal(buffer.readUInt32LE(buffer.length - 22), 0x06054b50, 'end of central directory signature');
  assert.equal(buffer.readUInt16LE(buffer.length - 22 + 10), Object.keys(entries).length, 'entry count');
  return entries;
}

test('createZip writes deflated and stored entries with valid checksums', () => {
  const longText = 'line of diagnostic text\n'.repeat(2000);
  const image = Buffer.from(Array.from({ length: 512 }, (_, index) => index % 256));
  const reportText = `# Report\nHello\n${'detail line\n'.repeat(100)}`;
  const archive = createZip([
    { name: 'report.md', data: reportText },
    { name: 'empty.txt', data: '' },
    { name: 'logs/husk.log', data: longText },
    { name: 'screenshot.png', data: image, compress: false },
  ], { date: new Date(2026, 11, 17, 12, 30, 0) });

  const entries = readZip(archive);
  assert.deepEqual(Object.keys(entries), ['report.md', 'empty.txt', 'logs/husk.log', 'screenshot.png']);
  assert.equal(entries['report.md'].method, 8);
  assert.equal(entries['report.md'].data.toString('utf8'), reportText);
  assert.equal(entries['empty.txt'].method, 0);
  assert.equal(entries['empty.txt'].data.length, 0);
  assert.equal(entries['logs/husk.log'].method, 8);
  assert.equal(entries['logs/husk.log'].data.toString('utf8'), longText);
  assert.equal(entries['screenshot.png'].method, 0);
  assert.equal(entries['screenshot.png'].flags & 0x0800, 0x0800);
  assert.ok(entries['screenshot.png'].data.equals(image));
  for (const entry of Object.values(entries)) {
    assert.equal(entry.crc, entry.actualCrc, 'crc matches content');
    assert.equal(entry.uncompressedSize, entry.data.length, 'uncompressed size matches');
  }
});

test('createZip supports UTF-8 names and rejects unsafe names', () => {
  const archive = createZip([{ name: 'notes/café.txt', data: 'ok' }]);
  const entries = readZip(archive);
  assert.equal(entries['notes/café.txt'].flags & 0x0800, 0x0800);
  assert.equal(entries['notes/café.txt'].data.toString('utf8'), 'ok');
  assert.throws(() => createZip([{ name: '../escape.txt', data: 'no' }]), /Unsafe ZIP entry/);
  assert.throws(() => createZip([{ name: '', data: 'no' }]), /name is required/);
  assert.throws(() => createZip('nope'), /must be an array/);
});

test('crc32 matches known values', () => {
  assert.equal(crc32(Buffer.from('')), 0);
  assert.equal(crc32(Buffer.from('123456789')), 0xCBF43926);
});
