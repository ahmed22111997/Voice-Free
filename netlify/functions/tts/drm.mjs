// Sec-MS-GEC v2 token for Microsoft Edge's read-aloud TTS service.
// Port of edge-tts (Python) drm.py — verified bit-exact against it.
import {
  SHA256_INITIAL, SHA256_STATE, SHA256_SCHEDULE, SHA256_ROUND_CONSTANTS,
  SHA256_ADJUSTMENT, SHA256_SIGMA0_ADJUSTMENT, SHA256_SIGMA1_ADJUSTMENT,
  CS64_COEFFICIENTS, CS64_FACTOR, CS64_ADJUSTMENT0, CS64_ADJUSTMENT1,
} from './drm-consts.mjs';

export const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const M = 0xFFFFFFFFn;
const WIN_EPOCH = 11644473600;

const BLOCK_CONSTANTS = [...SHA256_ROUND_CONSTANTS.slice(0, 14), SHA256_ADJUSTMENT, ...SHA256_ROUND_CONSTANTS.slice(15)];

const rol16 = (v) => { v &= M; return ((v << 16n) | (v >> 16n)) & M; };
const sigma0 = (v) => ((v >> 7n) ^ (v << 25n) ^ (v >> 18n) ^ (v << 14n) ^ (v >> 3n)) & M;
const sigma1 = (v) => ((v >> 17n) ^ (v << 15n) ^ (v >> 19n) ^ (v << 13n) ^ (v >> 10n)) & M;
const beInt = (bytes) => bytes.reduce((a, b) => (a << 8n) | BigInt(b), 0n);

function rounds(state, words, first = 0) {
  let [a, b, c, d, e, f, g, h] = state;
  const K = first === 14 ? BLOCK_CONSTANTS : SHA256_ROUND_CONSTANTS;
  for (let i = first; i < 64; i++) {
    const re = e * 0x100000001n, ra = a * 0x100000001n;
    const t1 = h + ((re >> 6n) ^ (re >> 11n) ^ (re >> 25n)) + (g ^ (e & (f ^ g))) + K[i] + words[i];
    const t2 = ((ra >> 2n) ^ (ra >> 13n) ^ (ra >> 22n)) + ((a & b) | (c & (a | b)));
    [a, b, c, d, e, f, g, h] = [(t1 + t2) & M, a, b, c, (d + t1) & M, e, f, g];
  }
  return [a, b, c, d, e, f, g, h];
}

function expand(words, first = 16) {
  for (let i = first; i < 64; i++) {
    const x = words[i - 2], y = words[i - 15];
    const s1 = (x >> 17n) ^ (x << 15n) ^ (x >> 19n) ^ (x << 13n) ^ (x >> 10n);
    const s0 = (y >> 7n) ^ (y << 25n) ^ (y >> 18n) ^ (y << 14n) ^ (y >> 3n);
    words.push((s1 + words[i - 7] + s0 + words[i - 16]) & M);
  }
}

function sha256Init(data) {
  const w = [...Array(14).fill(0n), beInt(data.slice(0, 3)), beInt(data.slice(3, 7))];
  for (let i = 16; i < 30; i++) {
    let v = SHA256_SCHEDULE[i - 16];
    if (i - 2 >= 14) v += i === 16 ? (sigma1(w[i - 2]) ^ SHA256_SIGMA1_ADJUSTMENT) : sigma1(w[i - 2]);
    if (i - 7 >= 14) v += w[i - 7];
    if (i - 15 >= 14) v += i === 29 ? (sigma0(w[i - 15]) ^ SHA256_SIGMA0_ADJUSTMENT) : sigma0(w[i - 15]);
    w.push(v & M);
  }
  w.push((sigma1(w[28]) + w[23] + sigma0(w[15]) + w[14] + SHA256_ADJUSTMENT - SHA256_ROUND_CONSTANTS[14]) & M);
  expand(w, 31);
  const r = rounds(SHA256_STATE, w, 14);
  return SHA256_INITIAL.map((x, i) => (x + r[i]) & M);
}

function sha256Digest(data) {
  const length = 57 + data.length;
  const padLen = (((55 - length) % 64) + 64) % 64;
  const tail = [...data.slice(7), 0x80, ...Array(padLen).fill(0)];
  const bits = BigInt(length * 8);
  for (let i = 7; i >= 0; i--) tail.push(Number((bits >> BigInt(i * 8)) & 0xFFn));
  let state = sha256Init(data.slice(0, 7));
  for (let off = 0; off < tail.length; off += 64) {
    const w = [];
    for (let j = 0; j < 16; j++) w.push(beInt(tail.slice(off + j * 4, off + j * 4 + 4)));
    expand(w);
    const r = rounds(state, w);
    state = state.map((x, i) => (x + r[i]) & M);
  }
  return state; // 8 big-endian words
}

function cs64(data, state) {
  // digest bytes are big-endian words; read first 8 bytes as two little-endian u32
  const bytes = [];
  for (const s of state) for (let i = 3; i >= 0; i--) bytes.push(Number((s >> BigInt(i * 8)) & 0xFFn));
  const le = (o) => BigInt(bytes[o]) | (BigInt(bytes[o + 1]) << 8n) | (BigInt(bytes[o + 2]) << 16n) | (BigInt(bytes[o + 3]) << 24n);
  const keyA = le(0) | 1n, keyB = le(4) | 1n;
  const factors = [(keyA * CS64_FACTOR) & M, (keyB * CS64_FACTOR) & M];
  const terms = CS64_COEFFICIENTS.map(([c], i) => (c * factors[i % 2]) & M);
  const offsets = CS64_COEFFICIENTS.map(([, o]) => o);

  const src = [0, ...data];
  while (src.length % 4) src.push(0);
  const words = [];
  for (let i = 0; i < src.length; i += 4) words.push(BigInt(src[i]) | (BigInt(src[i + 1]) << 8n) | (BigInt(src[i + 2]) << 16n) | (BigInt(src[i + 3]) << 24n));
  if (words.length % 2) words.push(0n);

  words.forEach((word, i) => {
    let term = word * (i % 2 === 0 ? keyA : keyB);
    let offset = rol16(word) * (i % 2 === 0 ? 0xEF0569FBn : 0xC31713DBn);
    if (i === 0) { term += CS64_ADJUSTMENT0 * factors[0]; offset += CS64_ADJUSTMENT1; }
    terms.push(term & M); offsets.push(offset & M);
  });

  let swapAcc = 0n, swapLast = 0n, st = 0n, acc = 0n;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16((offsets[i] + x) & M);
    let q = (t * 0x76F50F34n) & M;
    swapAcc += (rol16(q) * 0xC3EFEA97n + q) & M;
    t = rol16((offsets[i + 1] + y) & M);
    q = (t * 0x1881CE3Cn) & M;
    swapLast = (rol16(q) * 0x35BD1EC9n + q) & M;
    swapAcc = (swapAcc + swapLast) & M;

    st = (st * keyA + x) & M;
    st = (rol16(st) * 0xCF98B111n) & M;
    st = (rol16(st) * 0x87085B9Fn) & M;
    st = (rol16(st) * 0x12CEB96Dn) & M;
    st = (rol16(st) * 0x257E1D83n) & M;
    acc += st;
    t = (st * keyB + y) & M;
    t = (rol16(t) * 0xA27416F5n) & M;
    t = (rol16(t) * 0xD38396FFn) & M;
    st = (rol16((rol16(t) * 0x7C932B89n) & M) * 0xBFA49F69n) & M;
    acc = (acc + st) & M;
  }
  return [swapLast ^ st, swapAcc ^ acc];
}

const hex32le = (v) => [0, 8, 16, 24].map((s) => Number((v >> BigInt(s)) & 0xFFn).toString(16).padStart(2, '0')).join('');

export function secMsGec(unixSeconds = Date.now() / 1000) {
  let ticks = unixSeconds + WIN_EPOCH;
  ticks -= ticks % 300;
  // Same float math as the Python reference (ticks * 1e7, printed as an integer)
  const str = BigInt(ticks * 1e7).toString() + TRUSTED_CLIENT_TOKEN;
  const data = [...Buffer.from(str, 'ascii')];
  const state = sha256Digest(data);
  const [c1, c2] = cs64(data, state);
  const sha = state.map((s) => s.toString(16).padStart(8, '0')).join('');
  return `${(hex32le(c1) + hex32le(c2)).toUpperCase()}-${sha.toUpperCase()}`;
}
