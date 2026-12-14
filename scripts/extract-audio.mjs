/**
 * Extract original BGM (.mp3) and SFX (.wav) from the GRave Defense HD APK & resources.dz
 * into public/assets/audio/ and generate public/assets/audio/manifest.json.
 *
 * Usage: node scripts/extract-audio.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_APK = 'D:/fun/code/REA/com.artofbytes.gravedefence.hd_1.15.2_paid.apk';
const DEFAULT_RES_DZ = 'D:/fun/code/REA/_extracted/assets/resources.dz';
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'audio');

const HASH_TO_NAME = new Map([
  [0x0f1abff0, 'arrow'],
  [0xeb4a9cb7, 'cold_tower'],
  [0x7c954b6e, 'creo'],
  [0xde6b3fbd, 'double_shot'],
  [0x57921ec6, 'explosion'],
  [0x0f6c07f9, 'faza2'],
  [0x54bde1b9, 'hot_gun'],
  [0x7c9a14a5, 'life'],
  [0x0ff22e8d, 'money'],
  [0x0f90d83e, 'napalm'],
  [0xc28ac046, 'present'],
  [0x19dbda8d, 'rocket'],
  [0x1b80e3c5, 'select'],
  [0x7c9de843, 'shot'],
  [0xee441894, 'shot_big'],
  [0x20edd0a8, 'update'],
  [0x7c9ffcd8, 'wave'],
  [0x08695bb9, 'creep_death'],
  [0x860095a6, 'creep_egg'],
  [0x8600964a, 'creep_elf'],
  [0x1c5507f5, 'creep_gargul'],
  [0x09153088, 'creep_mummy'],
  [0x2f0eee68, 'creep_oborot'],
  [0x095d6f71, 'creep_queen'],
  [0x6b38f891, 'creep_robobunny'],
  [0x0976d10a, 'creep_santa'],
  [0x2949d8e7, 'creep_vampire'],
  [0x461d4d18, 'creep_worm'],
  [0x49a18e39, 'creep_zombie'],
  [0x6bf2fbf2, 'kamikaze'],
  [0x0d3ae8dd, 'mantus'],
]);

function decompressLzmaAlone(buf) {
  const props = buf[0];
  const lc = props % 9;
  const rem = (props / 9) | 0;
  const lp = rem % 5;
  const pb = (rem / 5) | 0;
  const outSize = Number(buf.readBigUInt64LE(5));
  let pos = 13;
  let range = 0xffffffff >>> 0;
  let code = 0;
  for (let i = 0; i < 5; i++) code = ((code << 8) | buf[pos++]) >>> 0;

  function norm() {
    if (range < 0x01000000) {
      range = (range << 8) >>> 0;
      code = ((code << 8) | (pos < buf.length ? buf[pos++] : 0)) >>> 0;
    }
  }
  function bit(probs, idx) {
    const p = probs[idx];
    const bound = ((range >>> 11) * p) >>> 0;
    if (code < bound) {
      range = bound;
      probs[idx] = p + ((2048 - p) >>> 5);
      norm();
      return 0;
    }
    range = (range - bound) >>> 0;
    code = (code - bound) >>> 0;
    probs[idx] = p - (p >>> 5);
    norm();
    return 1;
  }
  function directBits(n) {
    let res = 0;
    for (let i = 0; i < n; i++) {
      range >>>= 1;
      code = (code - range) >>> 0;
      const t = 0 - (code >>> 31);
      code = (code + (range & t)) >>> 0;
      norm();
      res = (res << 1) | (1 - (t & 1));
    }
    return res;
  }
  function bittree(probs, offset, bits) {
    let m = 1;
    for (let i = 0; i < bits; i++) m = (m << 1) | bit(probs, offset + m);
    return m - (1 << bits);
  }
  function revBittree(probs, offset, bits) {
    let m = 1;
    let sym = 0;
    for (let i = 0; i < bits; i++) {
      const b = bit(probs, offset + m);
      m = (m << 1) | b;
      sym |= b << i;
    }
    return sym;
  }
  function mkProbs(n) {
    const a = new Uint16Array(n);
    a.fill(1024);
    return a;
  }
  function makeLenDecoder() {
    return {
      choice: mkProbs(2),
      low: Array.from({ length: 16 }, () => mkProbs(8)),
      mid: Array.from({ length: 16 }, () => mkProbs(8)),
      high: mkProbs(256),
      decode(posState) {
        if (bit(this.choice, 0) === 0) return bittree(this.low[posState], 0, 3);
        if (bit(this.choice, 1) === 0) return 8 + bittree(this.mid[posState], 0, 3);
        return 16 + bittree(this.high, 0, 8);
      },
    };
  }

  const isMatch = mkProbs(12 << 4);
  const isRep = mkProbs(12);
  const isRepG0 = mkProbs(12);
  const isRepG1 = mkProbs(12);
  const isRepG2 = mkProbs(12);
  const isRep0Long = mkProbs(12 << 4);
  const posSlot = Array.from({ length: 4 }, () => mkProbs(64));
  const posDecoders = mkProbs(115);
  const align = mkProbs(16);
  const lenDec = makeLenDecoder();
  const repLenDec = makeLenDecoder();
  const litProbs = mkProbs(0x300 << (lc + lp));

  const out = Buffer.alloc(outSize);
  let outPos = 0;
  let state = 0;
  let rep0 = 0;
  let rep1 = 0;
  let rep2 = 0;
  let rep3 = 0;
  const posMask = (1 << pb) - 1;
  const lpMask = (1 << lp) - 1;

  while (outPos < outSize) {
    const posState = outPos & posMask;
    if (bit(isMatch, (state << 4) + posState) === 0) {
      const prevByte = outPos > 0 ? out[outPos - 1] : 0;
      const base = (((outPos & lpMask) << lc) + (prevByte >>> (8 - lc))) * 0x300;
      let sym = 1;
      if (state >= 7) {
        let matchByte = out[outPos - rep0 - 1];
        while (sym < 0x100) {
          const matchBit = (matchByte >>> 7) & 1;
          matchByte <<= 1;
          const b = bit(litProbs, base + ((1 + matchBit) << 8) + sym);
          sym = (sym << 1) | b;
          if (matchBit !== b) break;
        }
      }
      while (sym < 0x100) sym = (sym << 1) | bit(litProbs, base + sym);
      out[outPos++] = sym & 0xff;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
    } else {
      let len;
      if (bit(isRep, state) === 1) {
        if (bit(isRepG0, state) === 0) {
          if (bit(isRep0Long, (state << 4) + posState) === 0) {
            state = state < 7 ? 9 : 11;
            out[outPos] = out[outPos - rep0 - 1];
            outPos++;
            continue;
          }
        } else {
          let dist;
          if (bit(isRepG1, state) === 0) dist = rep1;
          else {
            if (bit(isRepG2, state) === 0) dist = rep2;
            else {
              dist = rep3;
              rep3 = rep2;
            }
            rep2 = rep1;
          }
          rep1 = rep0;
          rep0 = dist;
        }
        len = repLenDec.decode(posState) + 2;
        state = state < 7 ? 8 : 11;
      } else {
        rep3 = rep2;
        rep2 = rep1;
        rep1 = rep0;
        len = lenDec.decode(posState) + 2;
        state = state < 7 ? 7 : 10;
        const slot = bittree(posSlot[len - 2 < 4 ? len - 2 : 3], 0, 6);
        if (slot >= 4) {
          const numDirect = (slot >>> 1) - 1;
          rep0 = (2 | (slot & 1)) << numDirect;
          if (slot < 14) rep0 += revBittree(posDecoders, rep0 - slot - 1, numDirect);
          else {
            rep0 += directBits(numDirect - 4) << 4;
            rep0 += revBittree(align, 0, 4);
          }
        } else rep0 = slot;
      }
      for (let i = 0; i < len && outPos < outSize; i++) {
        out[outPos] = out[outPos - rep0 - 1];
        outPos++;
      }
    }
  }
  return out;
}

function encodeWavMono16(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function readZipEntries(zipBuf, targetNames) {
  // Locate End of Central Directory (PK\x05\x06)
  let eocd = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65557); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP EOCD not found');
  const cdOffset = zipBuf.readUInt32LE(eocd + 16);
  const totalEntries = zipBuf.readUInt16LE(eocd + 10);

  const wanted = new Set(targetNames);
  const result = new Map();
  let p = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (zipBuf.readUInt32LE(p) !== 0x02014b50) break;
    const method = zipBuf.readUInt16LE(p + 10);
    const compSize = zipBuf.readUInt32LE(p + 20);
    const nameLen = zipBuf.readUInt16LE(p + 28);
    const extraLen = zipBuf.readUInt16LE(p + 30);
    const commentLen = zipBuf.readUInt16LE(p + 32);
    const localOffset = zipBuf.readUInt32LE(p + 42);
    const name = zipBuf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    if (!wanted.has(name)) continue;
    const lNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const lExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const comp = zipBuf.subarray(dataStart, dataStart + compSize);
    const out = method === 0 ? Buffer.from(comp) : method === 8 ? zlib.inflateRawSync(comp) : null;
    if (!out) throw new Error(`Unsupported ZIP method ${method} for ${name}`);
    result.set(name, out);
  }
  return result;
}

function parseDtrzSoundGroups(dzBuf) {
  let p = 8;
  const numFiles = dzBuf.readUInt16LE(4);
  const numDirs = dzBuf.readUInt16LE(6);
  const cstr = () => {
    const end = dzBuf.indexOf(0, p);
    const s = dzBuf.toString('ascii', p, end);
    p = end + 1;
    return s;
  };
  const names = [];
  for (let i = 0; i <= numFiles; i++) names.push(cstr());
  names.shift();
  const dirs = [''];
  for (let i = 0; i < numDirs - 1; i++) dirs.push(cstr());
  const entries = [];
  for (let i = 0; i < numFiles; i++) {
    const dIdx = dzBuf.readUInt16LE(p);
    p += 6;
    entries.push({ dir: dirs[dIdx], name: names[i] });
  }
  p += 2;
  const numChunks = dzBuf.readUInt16LE(p);
  p += 2;

  const groups = [];
  for (let idx = 0; idx < numChunks; idx++) {
    const offset = dzBuf.readUInt32LE(p);
    p += 16;
    const entry = entries[idx];
    if (entry && entry.name === 'sound.group.bin') {
      const raw = decompressLzmaAlone(dzBuf.subarray(offset));
      groups.push({ dir: entry.dir, raw });
    }
  }
  return groups;
}

function main() {
  const musicDir = path.join(OUT_DIR, 'music');
  const sfxDir = path.join(OUT_DIR, 'sfx');
  fs.mkdirSync(musicDir, { recursive: true });
  fs.mkdirSync(sfxDir, { recursive: true });

  // 1. Extract MP3 music tracks from APK
  const apkBuf = fs.readFileSync(DEFAULT_APK);
  const musicFiles = readZipEntries(apkBuf, [
    'assets/sound/music/level_bg',
    'assets/sound/music/menu_sound',
  ]);
  const musicManifest = {};
  for (const [apkPath, outName] of [
    ['assets/sound/music/level_bg', 'level_bg.mp3'],
    ['assets/sound/music/menu_sound', 'menu_sound.mp3'],
  ]) {
    const buf = musicFiles.get(apkPath);
    if (!buf) throw new Error(`Missing ${apkPath} in APK`);
    fs.writeFileSync(path.join(musicDir, outName), buf);
    musicManifest[outName.replace('.mp3', '')] = `/assets/audio/music/${outName}`;
  }

  // 2. Extract and convert 16-bit PCM SFX from resources.dz sound.group.bin chunks
  const dzBuf = fs.readFileSync(DEFAULT_RES_DZ);
  const groups = parseDtrzSoundGroups(dzBuf);
  const sfxManifest = {};
  const writtenHashes = new Set();

  for (const { dir, raw } of groups) {
    const nameBlockLen = raw.readUInt32LE(10);
    let p = 10 + 4 + nameBlockLen + 4 + 4;
    const listHash = raw.readUInt32LE(p);
    p += 4;
    if (listHash !== 0xd5610dab) continue;
    const count = raw.readUInt32LE(p);
    p += 6; // count + 2-byte list header

    for (let i = 0; i < count; i++) {
      const itemLen = raw.readUInt32LE(p);
      const itemHash = raw.readUInt32LE(p + 4);
      const dataSize = raw.readUInt32LE(p + 8);
      const pcm = raw.subarray(p + 16, p + 16 + dataSize);
      const sampleRate = raw.readUInt32LE(p + 16 + dataSize);
      p += itemLen;

      const soundName = HASH_TO_NAME.get(itemHash) ?? `unk_${itemHash.toString(16)}`;
      if (!writtenHashes.has(itemHash)) {
        writtenHashes.add(itemHash);
        const wav = encodeWavMono16(pcm, sampleRate);
        fs.writeFileSync(path.join(sfxDir, `${soundName}.wav`), wav);
        sfxManifest[soundName] = `/assets/audio/sfx/${soundName}.wav`;
      } else {
        console.log(`  (dedup ${dir} -> ${soundName})`);
      }
    }
  }

  const manifest = {
    music: musicManifest,
    sfx: Object.fromEntries(Object.entries(sfxManifest).sort(([a], [b]) => a.localeCompare(b))),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(
    `Extracted ${Object.keys(musicManifest).length} music tracks and ${Object.keys(sfxManifest).length} unique SFX to ${OUT_DIR}`,
  );
}

main();
