// QR code generator (ISO/IEC 18004) without dependencies.
//   encode(text, { ecl: 'M' }) -> { version, ecl, mask, size, modules }
//   toSvg(qr, { size: 240 })   -> SVG string
// Byte mode with UTF-8, versions 1-10 (auto: the smallest that fits),
// error correction L/M/Q/H (Reed-Solomon over GF(256)), all 8 masks tried and
// the one with the lowest penalty kept. `modules[y][x]` is true for a dark
// module and has no quiet zone; toSvg() adds the quiet zone (4 modules).

const ECL = { L: 0, M: 1, Q: 2, H: 3 };
// Format-info bits of each level (ISO table 12): L=01, M=00, Q=11, H=10.
const ECL_FORMAT_BITS = [1, 0, 3, 2];
export const MAX_VERSION = 10;

// Per level (L, M, Q, H), index = version (1..10); ISO table 9.
const ECC_PER_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28],
];
const NUM_BLOCKS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8],
];

const PENALTY_N1 = 3;
const PENALTY_N2 = 3;
const PENALTY_N3 = 40;
const PENALTY_N4 = 10;

// ---------- tables ----------

// Modules left for data + ECC after all function patterns.
function rawDataModules(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}

export function dataCodewords(ver, ecl) {
  const e = ECL[ecl];
  return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[e][ver] * NUM_BLOCKS[e][ver];
}

// Max UTF-8 bytes that fit in byte mode at this version and level.
export function byteCapacity(ver, ecl) {
  const ccBits = ver <= 9 ? 8 : 16;
  return Math.floor((dataCodewords(ver, ecl) * 8 - 4 - ccBits) / 8);
}

export function alignmentPositions(ver) {
  if (ver === 1) return [];
  const size = ver * 4 + 17;
  const numAlign = Math.floor(ver / 7) + 2;
  const step = Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
}

// 15-bit format info (level + mask), BCH(15,5) and the 0x5412 mask applied.
export function formatBits(ecl, mask) {
  const data = (ECL_FORMAT_BITS[ECL[ecl]] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

// 18-bit version info for versions >= 7, BCH(18,6).
export function versionBits(ver) {
  let rem = ver;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (ver << 12) | rem;
}

// ---------- Reed-Solomon over GF(2^8), polynomial 0x11D ----------

function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

// ECC codewords for one block of data codewords.
export function rsEncode(data, degree) {
  const divisor = rsDivisor(degree);
  const result = new Array(degree).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift();
    result.push(0);
    for (let i = 0; i < degree; i++) result[i] ^= gfMul(divisor[i], factor);
  }
  return result;
}

// ---------- data codewords ----------

function utf8(text) {
  return Array.from(new TextEncoder().encode(String(text)));
}

// Mode, count, data, terminator and pad bytes -> data codewords of `ver`.
export function dataCodewordsFor(bytes, ver, ecl) {
  const capacityBits = dataCodewords(ver, ecl) * 8;
  const bits = [];
  const put = (value, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  if (bits.length > capacityBits) throw new RangeError('QR: data too long for this version');
  put(0, Math.min(4, capacityBits - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    out.push(byte);
  }
  for (let pad = 0xec; out.length < capacityBits / 8; pad ^= 0xec ^ 0x11) out.push(pad);
  return out;
}

// Split into blocks, add ECC to each, interleave (ISO 7.6).
function addEccAndInterleave(data, ver, ecl) {
  const e = ECL[ecl];
  const numBlocks = NUM_BLOCKS[e][ver];
  const eccLen = ECC_PER_BLOCK[e][ver];
  const rawCodewords = Math.floor(rawDataModules(ver) / 8);
  const numShort = numBlocks - (rawCodewords % numBlocks);
  const shortLen = Math.floor(rawCodewords / numBlocks);
  const blocks = [];
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
    k += dat.length;
    const ecc = rsEncode(dat, eccLen);
    if (i < numShort) dat.push(0); // placeholder, skipped below
    blocks.push(dat.concat(ecc));
  }
  const result = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortLen - eccLen || j >= numShort) result.push(block[i]);
    });
  }
  return result;
}

// ---------- matrix ----------

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function makeGrid(size) {
  return Array.from({ length: size }, () => new Array(size).fill(false));
}

function drawFunctionPatterns(m) {
  const { size, ver } = m;
  for (let i = 0; i < size; i++) {
    m.setFn(6, i, i % 2 === 0);
    m.setFn(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) m.setFn(x, y, dist !== 2 && dist !== 4);
      }
    }
  }
  const pos = alignmentPositions(ver);
  const n = pos.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          m.setFn(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  drawFormat(m, 0); // reserve the area; real bits are drawn after masking
  if (ver >= 7) {
    const bits = versionBits(ver);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      m.setFn(a, b, bit);
      m.setFn(b, a, bit);
    }
  }
}

function drawFormat(m, mask) {
  const { size } = m;
  const bits = formatBits(m.ecl, mask);
  const bit = (i) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) m.setFn(8, i, bit(i));
  m.setFn(8, 7, bit(6));
  m.setFn(8, 8, bit(7));
  m.setFn(7, 8, bit(8));
  for (let i = 9; i < 15; i++) m.setFn(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) m.setFn(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) m.setFn(8, size - 15 + i, bit(i));
  m.setFn(8, size - 8, true); // the dark module
}

function drawCodewords(m, codewords) {
  const { size, modules, isFn } = m;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip the vertical timing column
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFn[y][x] && i < codewords.length * 8) {
          modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
        // Remainder bits stay light (false), as the standard requires.
      }
    }
  }
}

function applyMask(m, mask) {
  const fn = MASKS[mask];
  for (let y = 0; y < m.size; y++) {
    for (let x = 0; x < m.size; x++) {
      if (!m.isFn[y][x] && fn(x, y)) m.modules[y][x] = !m.modules[y][x];
    }
  }
}

// Penalty score of a finished symbol (ISO 7.8.3, rules N1-N4).
export function penalty(modules) {
  const size = modules.length;
  let score = 0;
  const line = (get) => {
    let s = 0;
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && get(i) === get(i - 1)) {
        run++;
      } else {
        if (run >= 5) s += PENALTY_N1 + (run - 5);
        run = 1;
      }
    }
    const a = [true, false, true, true, true, false, true, false, false, false, false];
    const b = a.slice().reverse();
    for (let i = 0; i + 11 <= size; i++) {
      let ma = true;
      let mb = true;
      for (let k = 0; k < 11 && (ma || mb); k++) {
        const v = get(i + k);
        if (v !== a[k]) ma = false;
        if (v !== b[k]) mb = false;
      }
      if (ma) s += PENALTY_N3;
      if (mb) s += PENALTY_N3;
    }
    return s;
  };
  for (let y = 0; y < size; y++) score += line((x) => modules[y][x]);
  for (let x = 0; x < size; x++) score += line((y) => modules[y][x]);
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = modules[y][x];
      if (c) dark++;
      if (x + 1 < size && y + 1 < size && c === modules[y][x + 1] &&
          c === modules[y + 1][x] && c === modules[y + 1][x + 1]) score += PENALTY_N2;
    }
  }
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += Math.max(0, k) * PENALTY_N4;
  return score;
}

function buildSymbol(codewords, ver, ecl, mask) {
  const size = ver * 4 + 17;
  const m = {
    ver, ecl, size,
    modules: makeGrid(size),
    isFn: makeGrid(size),
    setFn(x, y, dark) {
      this.modules[y][x] = dark;
      this.isFn[y][x] = true;
    },
  };
  drawFunctionPatterns(m);
  drawCodewords(m, codewords);
  applyMask(m, mask);
  drawFormat(m, mask);
  return m.modules;
}

// ---------- public API ----------

export function encode(text, options = {}) {
  const ecl = options.ecl || 'M';
  if (!(ecl in ECL)) throw new RangeError(`QR: unknown error correction level ${ecl}`);
  const minVersion = options.minVersion || 1;
  const maxVersion = Math.min(options.maxVersion || MAX_VERSION, MAX_VERSION);
  const forcedMask = options.mask === undefined ? -1 : options.mask;
  const bytes = utf8(text);
  let ver = minVersion;
  while (ver <= maxVersion && bytes.length > byteCapacity(ver, ecl)) ver++;
  if (ver > maxVersion) {
    throw new RangeError(`QR: ${bytes.length} bytes do not fit in version ${maxVersion}-${ecl}`);
  }
  const codewords = addEccAndInterleave(dataCodewordsFor(bytes, ver, ecl), ver, ecl);
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    if (forcedMask >= 0 && mask !== forcedMask) continue;
    const modules = buildSymbol(codewords, ver, ecl, mask);
    const score = penalty(modules);
    if (!best || score < best.score) best = { mask, modules, score };
  }
  return { version: ver, ecl, mask: best.mask, size: ver * 4 + 17, modules: best.modules };
}

const escapeXml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// SVG of the symbol. Dark modules use `currentColor`; the svg itself sets
// color="#000" (a presentation attribute, so CSS such as `.qr { color: … }`
// wins). Behind the code there is always a light backing (`background`,
// default white) with the quiet zone, so the code stays dark-on-light and
// scannable in the dark theme too.
export function toSvg(qr, options = {}) {
  const size = options.size === undefined ? 240 : options.size;
  const margin = options.margin === undefined ? 4 : options.margin;
  const background = options.background || '#fff';
  const n = qr.size + margin * 2;
  let d = '';
  qr.modules.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let len = 1;
      while (x + len < row.length && row[x + len]) len++;
      d += `M${x + margin} ${y + margin}h${len}v1h-${len}z`;
      x += len - 1;
    }
  });
  const label = options.label ? ` aria-label="${escapeXml(options.label)}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${size}" ` +
    `height="${size}" role="img"${label} color="#000" shape-rendering="crispEdges">` +
    `<rect width="${n}" height="${n}" rx="${Math.min(margin, 2)}" fill="${escapeXml(background)}"/>` +
    `<path d="${d}" fill="currentColor"/></svg>`;
}
