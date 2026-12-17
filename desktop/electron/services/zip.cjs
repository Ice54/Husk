// Minimal dependency-free ZIP writer for local diagnostics bundles.
// Uses deflate (method 8) when it saves space, otherwise stores (method 0).
const zlib = require('node:zlib');

const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const UTF8_FLAG = 0x0800;

let crcTable = null;

function table() {
  if (crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  return crcTable;
}

function crc32(buffer) {
  const value = Buffer.isBuffer(buffer) ? buffer : Buffer.from(String(buffer ?? ''), 'utf8');
  const lookup = table();
  let crc = 0xFFFFFFFF;
  for (let index = 0; index < value.length; index += 1) {
    crc = lookup[(crc ^ value[index]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function dosDateTime(date) {
  const value = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = Math.max(1980, value.getFullYear());
  const time = ((value.getHours() & 0x1F) << 11) | ((value.getMinutes() & 0x3F) << 5) | (Math.floor(value.getSeconds() / 2) & 0x1F);
  const day = (((year - 1980) & 0x7F) << 9) | (((value.getMonth() + 1) & 0x0F) << 5) | (value.getDate() & 0x1F);
  return { time, date: day };
}

function normalizeName(name) {
  const value = String(name || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!value) throw new Error('ZIP entry name is required.');
  if (value.split('/').includes('..')) throw new Error(`Unsafe ZIP entry name: ${name}`);
  return value;
}

function createZip(entries, options = {}) {
  if (!Array.isArray(entries)) throw new Error('ZIP entries must be an array.');
  const { time, date } = dosDateTime(options.date);
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid ZIP entry.');
    const name = normalizeName(entry.name);
    const nameBuffer = Buffer.from(name, 'utf8');
    const original = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data ?? ''), 'utf8');
    const shouldCompress = entry.compress !== false && original.length > 0;
    const compressed = shouldCompress ? zlib.deflateRawSync(original, { level: 9 }) : null;
    const useDeflate = !!compressed && compressed.length < original.length;
    const payload = useDeflate ? compressed : original;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(original);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(original.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28);

    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    directory.writeUInt16LE(20, 4);
    directory.writeUInt16LE(20, 6);
    directory.writeUInt16LE(UTF8_FLAG, 8);
    directory.writeUInt16LE(method, 10);
    directory.writeUInt16LE(time, 12);
    directory.writeUInt16LE(date, 14);
    directory.writeUInt32LE(checksum, 16);
    directory.writeUInt32LE(payload.length, 20);
    directory.writeUInt32LE(original.length, 24);
    directory.writeUInt16LE(nameBuffer.length, 28);
    directory.writeUInt16LE(0, 30);
    directory.writeUInt16LE(0, 32);
    directory.writeUInt16LE(0, 34);
    directory.writeUInt16LE(0, 36);
    directory.writeUInt32LE(0, 38);
    directory.writeUInt32LE(offset, 42);

    chunks.push(local, nameBuffer, payload);
    central.push(directory, nameBuffer);
    offset += local.length + nameBuffer.length + payload.length;
  }

  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_SIGNATURE, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...chunks, centralBuffer, end]);
}

module.exports = { createZip, crc32 };
