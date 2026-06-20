// Export a generated site as a clean, deployable ZIP bundle.
//
// Generated sites live on the server under sites/<id>/ and are only ever
// viewed through it. This turns one into a self-contained folder anybody can
// drop onto Netlify / Cloudflare Pages / GitHub Pages / an S3 bucket:
//   index.html         — the design, with the live image-loader widget
//                        (the pill + status.json polling) stripped out
//   assets/…           — every real image the design references
//   about.txt          — the yes/no choices that produced the site
//
// The ZIP is written with a tiny dependency-free store-only (no compression)
// writer so export needs no new npm packages. Store ZIPs are universally
// readable (unzip, Finder, Windows Explorer, every language's stdlib).

const fs = require('fs');
const path = require('path');

// ---------- CRC-32 (ZIP checksum) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- minimal store-only ZIP writer ----------
// Builds a ZIP from [{ name, data:Buffer }] entries. Method 0 (stored), so
// compressed size == uncompressed size and there is nothing to inflate.
function makeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const size = data.length;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);     // local file header signature
    local.writeUInt16LE(20, 4);             // version needed
    local.writeUInt16LE(0x0800, 6);         // flags: bit 11 = UTF-8 names
    local.writeUInt16LE(0, 8);              // method: 0 = stored
    local.writeUInt16LE(0, 10);             // mod time
    local.writeUInt16LE(0, 12);             // mod date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);          // compressed size
    local.writeUInt32LE(size, 22);          // uncompressed size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);             // extra field length
    chunks.push(local, nameBuf, data);

    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);       // central directory signature
    cen.writeUInt16LE(20, 4);               // version made by
    cen.writeUInt16LE(20, 6);               // version needed
    cen.writeUInt16LE(0x0800, 8);           // flags
    cen.writeUInt16LE(0, 10);               // method
    cen.writeUInt16LE(0, 12);               // mod time
    cen.writeUInt16LE(0, 14);               // mod date
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(size, 20);
    cen.writeUInt32LE(size, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt16LE(0, 30);               // extra length
    cen.writeUInt16LE(0, 32);               // comment length
    cen.writeUInt16LE(0, 34);               // disk number
    cen.writeUInt16LE(0, 36);               // internal attrs
    cen.writeUInt32LE(0, 38);               // external attrs
    cen.writeUInt32LE(offset, 42);          // local header offset
    central.push(Buffer.concat([cen, nameBuf]));

    offset += local.length + nameBuf.length + data.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);         // end of central directory signature
  end.writeUInt16LE(0, 4);                  // disk number
  end.writeUInt16LE(0, 6);                  // central dir disk
  end.writeUInt16LE(entries.length, 8);     // entries this disk
  end.writeUInt16LE(entries.length, 10);    // total entries
  end.writeUInt32LE(centralBuf.length, 12); // central dir size
  end.writeUInt32LE(offset, 16);            // central dir offset
  end.writeUInt16LE(0, 20);                 // comment length

  return Buffer.concat([...chunks, centralBuf, end]);
}

// ---------- site -> deployable HTML ----------
// Remove the injected image-loader widget (the fixed pill + its polling
// script) so the exported page is standalone — it must not try to fetch
// status.json or POST /api/sites/:id/skip on a server that isn't there.
function cleanIndexHtml(html) {
  let out = html;
  // The widget is `<div id="ail" …> … </div>\n<script> … </script>` injected
  // right before </body>. Strip the div (through its inline <style>) and the
  // loader <script> that follows it.
  out = out.replace(/\n?<div id="ail"[\s\S]*?<\/div>\s*<script>[\s\S]*?<\/script>/i, '');
  // Belt-and-suspenders: drop any stray leftover pieces.
  out = out.replace(/\n?<div id="ail"[\s\S]*?<\/div>/i, '');
  return out;
}

function humanChoices(meta) {
  const sel = (meta && meta.selections) || {};
  const lines = Object.entries(sel).map(([k, v]) => `  ${k}: ${[].concat(v).join(', ')}`);
  return [
    'This website was built with AI Website Maker — no typing, just yes/no.',
    '',
    'The choices that produced it:',
    ...(lines.length ? lines : ['  (none recorded)']),
    '',
    meta && meta.generator ? `Generator: ${meta.generator}` : '',
    meta && meta.createdAt ? `Created:   ${meta.createdAt}` : '',
    '',
    'To publish: upload this whole folder (index.html + assets/) to any',
    'static host — Netlify, Cloudflare Pages, GitHub Pages, S3, or open',
    'index.html straight from disk.',
  ].filter((l) => l !== undefined).join('\n');
}

// Build the ZIP buffer for a site directory. Returns { buffer, filename }.
// Only index.html + assets/ ship — internal server bookkeeping files
// (preview.html, status.json, choices.json, .skip-images) are left out.
// Throws if the directory has no index.html.
function buildSiteZip(dir, id) {
  const indexPath = path.join(dir, 'index.html');
  if (!fs.existsSync(indexPath)) throw new Error('site has no index.html');

  let meta = {};
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'choices.json'), 'utf8')); } catch { /* optional */ }

  const entries = [];
  const rawIndex = fs.readFileSync(indexPath, 'utf8');
  entries.push({ name: 'index.html', data: Buffer.from(cleanIndexHtml(rawIndex), 'utf8') });

  // Bundle every real asset the site can reference (images, svgs, fonts…).
  const assetsDir = path.join(dir, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const f of fs.readdirSync(assetsDir)) {
      const p = path.join(assetsDir, f);
      if (fs.statSync(p).isFile() && !f.startsWith('.')) {
        entries.push({ name: `assets/${f}`, data: fs.readFileSync(p) });
      }
    }
  }

  entries.push({ name: 'about.txt', data: Buffer.from(humanChoices(meta), 'utf8') });

  return { buffer: makeZip(entries), filename: `${id}.zip` };
}

module.exports = { buildSiteZip, cleanIndexHtml, makeZip, crc32 };
