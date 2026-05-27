// Turns wizard choices into a single-page website in two stages:
//   1. A local coding CLI (claude or codex) designs the full HTML with
//      <img data-image-prompt="..."> placeholders instead of real images.
//   2. The placeholders are filled: by default a second CLI call draws an
//      SVG illustration per placeholder (IMG_BACKEND=cli); IMG_BACKEND=openai
//      uses lib/images.js instead; IMG_BACKEND=none keeps placeholders.
//
// GEN_BACKEND: 'claude' (default) | 'codex' | 'mock'. CLI failures fall back
// to the deterministic mock so the wizard never dead-ends.

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { CATEGORIES } = require('./schema');
const { mockSite } = require('./mock-site');
const { generateImage } = require('./images');
const { DESIGN_SYSTEM_PROMPT } = require('./design-prompt');
const { drawWildcards, drawArchitecture } = require('./wildcards');

const SITES_DIR = path.join(__dirname, '..', 'sites');
const TIMEOUT_MS = Number(process.env.GEN_TIMEOUT_MS || 600000);
const PLACEHOLDER_SRC = 'assets/placeholder.svg';

const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1536 1024">
<rect width="1536" height="1024" fill="#e8e8ec"/>
<circle cx="600" cy="420" r="90" fill="#c9c9d2"/>
<path d="M300 800 L640 540 L880 720 L1080 580 L1236 800 Z" fill="#c9c9d2"/>
</svg>`;

const WAITING_PREVIEW = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#0d0d14;color:#55556a;font:500 15px/1.4 system-ui;display:grid;place-items:center;min-height:100vh}
.w{display:flex;flex-direction:column;align-items:center;gap:18px}
.r{width:42px;height:42px;border:3px solid #23232e;border-top-color:#6c5ce7;border-radius:50%;animation:spin .9s linear infinite}
.p{animation:pulse 1.6s ease-in-out infinite}
@keyframes spin{to{transform:rotate(360deg)}}@keyframes pulse{50%{opacity:.35}}
</style></head><body><div class="w"><div class="r"></div><div class="p">Designing your site…</div></div></body></html>`;

async function generateSite(selections, { onStatus = () => {}, onPreview = null, model = 'haiku', deferImages = false } = {}) {
  const backend = (process.env.GEN_BACKEND || 'claude').toLowerCase();
  const startedAt = Date.now();
  const id = `site-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const dir = path.join(SITES_DIR, id);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });

  // Live build preview: the raw design stream is written to preview.html as
  // it arrives, so the UI can show the page forming section by section.
  const writePreview = (content) => {
    try { fs.writeFileSync(path.join(dir, 'preview.html'), content); } catch { /* best effort */ }
  };
  let lastStream = 0;
  const streamPreview = (raw) => {
    const now = Date.now();
    if (now - lastStream < 800) return; // throttle disk writes
    lastStream = now;
    const start = raw.search(/<!doctype html|<html/i);
    if (start < 0) return;
    const doc = raw.slice(start);
    // Hold the instant draft on screen until the real stream has something
    // styled to show (a closed style block + body content) — swapping to a
    // half-written <head> would replace a full page with a blank one.
    if (!/<\/style>/i.test(doc) || !/<body/i.test(doc)) return;
    writePreview(doc);
  };
  // Fast tier = single design pass. The audit and polish rewrites are what
  // make builds take 10+ min — they stay for the quality tiers.
  // FULL_PIPELINE=1 forces them on for haiku too.
  const fastMode = model === 'haiku' && process.env.FULL_PIPELINE !== '1';

  // Fast tier: a clean loader until the real design streams in (the draft
  // would only be on screen for seconds and reads as a bait-and-switch).
  // Slower tiers get the instant draft: the deterministic mock (honors
  // palette/vibe choices) renders in under a second, so the user sees a
  // full site immediately while the custom design streams in behind it.
  try {
    writePreview(fastMode ? WAITING_PREVIEW : injectDraftBadge(mockSite(selections)));
  } catch {
    writePreview(WAITING_PREVIEW);
  }
  if (onPreview) onPreview(`/sites/${id}/preview.html`);

  const wildcards = drawWildcards(2);
  const architecture = drawArchitecture();
  let html = null;
  let generator = backend === 'mock' ? 'mock' : `${backend}/${model}`;

  // Sectioned parallel design (SECTIONED=1, experimental): measured SLOWER
  // than the streaming single pass (233s vs 197s; hero at 172s vs ~50s)
  // because the shell call carries all the base CSS — and section seams
  // caused integration bugs (empty stats, unfired scroll-fades). Kept
  // behind a flag for future slim-shell iteration.
  if (fastMode && backend === 'claude' && process.env.SECTIONED === '1') {
    try {
      html = await sectionedDesign(selections, wildcards, model, { streamPreview, writePreview, onStatus });
      generator = `${backend}/${model} (sectioned)`;
    } catch (err) {
      onStatus(`Sectioned design failed (${err.message}) — single pass…`);
    }
  }

  if (!html && backend !== 'mock') {
    try {
      onStatus(`Asking ${backend} (${model}) to design your site…`);
      html = await runCli(backend, buildPrompt(selections, wildcards, architecture), extractHtml, model, [], streamPreview)
        .catch(() => {
          onStatus('Design call failed — retrying once…');
          return runCli(backend, buildPrompt(selections, wildcards, architecture), extractHtml, model, [], streamPreview);
        });
      // Guard against instruction-drop under heavy art direction: a design
      // with no image placeholders gets one retry with an explicit reminder.
      if (parsePlaceholders(html).length < 2) {
        onStatus('Design came back without image placeholders — retrying…');
        html = await runCli(
          backend,
          buildPrompt(selections, wildcards, architecture) +
            '\n\nCRITICAL REMINDER: the page MUST contain 2 to 4 <img src="' + PLACEHOLDER_SRC + '" data-image-prompt="..." data-image-size="..."> placeholders as specified above. A page without them is rejected.',
          extractHtml,
          model
        );
      }
    } catch (err) {
      onStatus(`${backend} failed (${err.message}), using built-in generator`);
    }
  }
  if (!html) {
    if (backend !== 'mock') generator = `mock (fallback from ${backend})`;
    html = mockSite(selections);
  } else {
    writePreview(html);
    // Stage 1.5: models habitually regress to stacked bands no matter how the
    // architecture is phrased — audit-and-restructure before filling images.
    if (architecture && !fastMode) {
      try {
        onStatus('Auditing architecture compliance…');
        const revised = await runCli(backend, revisePrompt(html, architecture), extractHtml, model, [], streamPreview);
        if (revised && parsePlaceholders(revised).length >= 2) html = revised;
      } catch { /* keep the original design */ }
      writePreview(html);
    }
    fs.writeFileSync(path.join(dir, PLACEHOLDER_SRC), PLACEHOLDER_SVG);
    fs.writeFileSync(path.join(dir, 'index.html'), html); // previewable before images land

    // Skip control + live status for the on-page loader widget.
    const skipFile = path.join(dir, '.skip-images');
    const shouldStop = () => fs.existsSync(skipFile);
    const totalImgs = parsePlaceholders(html).length;
    const writeStatus = (phase, files = []) => {
      try {
        fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ phase, total: totalImgs, files }));
      } catch { /* best effort */ }
    };
    const writeMeta = (extra) => fs.writeFileSync(
      path.join(dir, 'choices.json'),
      JSON.stringify({ selections, model, generator, wildcards, architecture, createdAt: new Date().toISOString(), ...extra }, null, 2)
    );

    // Everything after the design stage: images -> scrub -> polish -> final
    // writes. Runs inline normally, or detached when images are deferred.
    const finishBuild = async (notify) => {
      let out = html;
      writeStatus('images');
      out = await fillImagePlaceholders(out, dir, backend, model, parseDesignBrief(out), notify, (partial, files) => {
        writePreview(partial);
        writeStatus('images', files);
        if (deferImages) fs.writeFileSync(path.join(dir, 'index.html'), injectLoader(partial, id));
      }, shouldStop);
      out = scrubPlaceholders(out, dir);
      writePreview(out);
      if (process.env.VISUAL_PASS !== '0' && !fastMode && !shouldStop()) {
        writeStatus('polish');
        try {
          notify('Looking at the rendered page…');
          out = await visualPolish(out, dir, model, notify);
        } catch (err) {
          notify(`Visual pass skipped (${err.message})`);
        }
      }
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      writePreview(out);
      fs.writeFileSync(path.join(dir, 'index.html'), out);
      writeMeta({ seconds, imagesSkipped: shouldStop() || undefined });
      writeStatus('done');
      return out;
    };

    if (deferImages && totalImgs) {
      // Ship the page now — placeholders visible, loader widget at the bottom;
      // images/polish continue in the background and land on the live page.
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      fs.writeFileSync(path.join(dir, 'index.html'), injectLoader(html, id));
      writeStatus('images');
      writeMeta({ seconds, imagesPending: true });
      finishBuild(() => {}).catch(() => writeStatus('done'));
      return { url: `/sites/${id}/`, id, generator, seconds, imagesPending: true };
    }

    html = await finishBuild(onStatus);
    return { url: `/sites/${id}/`, id, generator, seconds: Math.round((Date.now() - startedAt) / 1000) };
  }

  // mock path (or CLI fallback): instant, no images to fill
  const seconds = Math.round((Date.now() - startedAt) / 1000);
  writePreview(html);
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  fs.writeFileSync(
    path.join(dir, 'choices.json'),
    JSON.stringify({ selections, model, generator, wildcards, architecture, seconds, createdAt: new Date().toISOString() }, null, 2)
  );
  return { url: `/sites/${id}/`, id, generator, seconds };
}

// Badge on the instant-draft preview: sets expectations that this page is a
// placeholder while the custom design streams in over it.
function injectDraftBadge(html) {
  const badge = `
<div style="position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:9px;background:#111118f2;color:#e8e8f0;font:500 13px/1 system-ui;padding:10px 16px;border-radius:999px;box-shadow:0 8px 30px rgba(0,0,0,.45)">
<span style="width:11px;height:11px;border:2px solid #6c5ce7;border-top-color:transparent;border-radius:50%;display:inline-block;animation:adspin .8s linear infinite"></span>
Instant draft — your custom design is being written live and will replace this page…
<style>@keyframes adspin{to{transform:rotate(360deg)}}</style>
</div>`;
  return html.includes('</body>') ? html.replace('</body>', `${badge}\n</body>`) : html + badge;
}

// Bottom loader on the shipped page while images generate: shows progress,
// hot-swaps each finished image in (slots keep their data-image-prompt attr,
// so slot order is stable), offers skip, reloads once when the build is done.
function injectLoader(html, id) {
  const widget = `
<div id="ail" role="status" aria-live="polite" style="position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:10px;background:#111118f2;color:#e8e8f0;font:500 13px/1 system-ui;padding:10px 14px;border-radius:999px;box-shadow:0 8px 30px rgba(0,0,0,.45);backdrop-filter:blur(6px)">
<span aria-hidden="true" style="width:12px;height:12px;border:2px solid #6c5ce7;border-top-color:transparent;border-radius:50%;display:inline-block;animation:ailspin .8s linear infinite"></span>
<span id="ail-t">Generating images…</span>
<button id="ail-skip" type="button" aria-label="Skip remaining images" style="background:none;border:1px solid #444;color:#aaa;border-radius:999px;padding:5px 10px;font:inherit;cursor:pointer">Skip images</button>
<style>@keyframes ailspin{to{transform:rotate(360deg)}}#ail-skip:focus-visible{outline:2px solid #6c5ce7;outline-offset:2px}@media(prefers-reduced-motion:reduce){#ail span[aria-hidden]{animation:none}}</style>
</div>
<script>(function(){
var slots=[].slice.call(document.querySelectorAll('img[data-image-prompt]'));
var applied={};
function poll(){fetch('status.json?t='+Date.now()).then(function(r){return r.json()}).then(function(s){
  if(s.phase==='done'){location.reload();return}
  var t=document.getElementById('ail-t');
  if(s.label){t.textContent=s.label;}
  else if(s.phase==='polish'){t.textContent='Polishing the design…';}
  else{var files=s.files||[];var done=files.filter(Boolean).length;
    t.textContent='Generating images… '+done+'/'+s.total;
    files.forEach(function(f,i){if(f&&!applied[i]&&slots[i]){applied[i]=1;slots[i].src=f+'?t='+Date.now();}});}
  setTimeout(poll,3000);
}).catch(function(){setTimeout(poll,4000)})}
poll();
document.getElementById('ail-skip').onclick=function(){
  fetch('/api/sites/${id}/skip',{method:'POST'});
  document.getElementById('ail-t').textContent='Skipping remaining images…';
  this.disabled=true;this.style.opacity=.5;};
})()</script>`;
  return html.includes('</body>') ? html.replace('</body>', `${widget}\n</body>`) : html + widget;
}

// ---------- speculative pre-generation ----------
// The buttons are clicked slowly (by a dog!) — a full session takes 3-5 min.
// As soon as the core choices land (siteType, vibe, palette; model is picked
// in setup), we start designing with tasteful assumptions for the rest AND
// pre-generate on-brand images from those same core choices. When the dog
// finishes, the site opens immediately, then visibly refines itself from the
// later choices while a pill narrates ("Applying…"), and the pre-generated
// assets are used regardless of late changes.

let spec = null;

function speculativeStart(selections, model = 'haiku') {
  const backend = (process.env.GEN_BACKEND || 'claude').toLowerCase();
  if (backend !== 'claude') return;
  if (!selections.siteType || !selections.vibe || !selections.palette) return;
  const key = [selections.siteType, selections.vibe, selections.palette, model].join('|');
  if (spec && spec.key === key) return; // already running for these cores

  const snapshot = JSON.parse(JSON.stringify(selections));
  const wildcards = drawWildcards(2);
  const architecture = drawArchitecture();
  const preDir = path.join(SITES_DIR, '.pregen', key.replace(/[^\w-]+/g, '_') + '-' + Date.now());
  fs.mkdirSync(path.join(preDir, 'assets'), { recursive: true });

  const prompt = buildPrompt(snapshot, wildcards, architecture) + `

NOTE: categories marked "none picked" are still being decided by the user — choose whatever best serves the brand for those; a quick refine will adjust afterwards.`;

  const specLog = (msg) => {
    try { fs.appendFileSync(path.join(SITES_DIR, '.pregen', 'spec.log'), `${new Date().toISOString()} [${key}] ${msg}\n`); } catch { }
  };
  specLog('speculation started');
  spec = {
    key, snapshot, wildcards, architecture, preDir, startedAt: Date.now(),
    // transient CLI failures happen — retry once, like the main design path
    design: runCli('claude', prompt, extractHtml, model)
      .catch((e) => { specLog(`design attempt 1 failed: ${e.message} — retrying`); return runCli('claude', prompt, extractHtml, model); })
      .catch((e) => { specLog(`design failed for good: ${e.message}`); return null; }),
    assets: (process.env.IMG_BACKEND || 'codex').toLowerCase() === 'codex'
      ? codexImages(pregenPlaceholders(snapshot), preDir, () => {}).catch((e) => { specLog(`assets failed: ${e.message}`); return []; })
      : Promise.resolve([]),
  };
}

function pregenPlaceholders(sel) {
  const base = `for a ${sel.siteType} website with a ${sel.vibe} mood and a ${sel.palette}-inspired color palette; art-directed, editorial, cohesive film-like grading; no text or signage in the image`;
  return [
    { prompt: `wide hero photograph ${base}`, size: '1536x1024' },
    { prompt: `square detail photograph ${base}`, size: '1024x1024' },
    { prompt: `tall atmospheric photograph ${base}`, size: '1024x1536' },
  ];
}

function speculativeDiscard() { spec = null; }

// Called when the dog finishes. Returns a result fast (site opens with the
// speculative design), then refines + attaches assets in the background,
// narrated by the on-page pill; the page reloads itself when final.
async function speculativeFinish(selections, { onStatus = () => {}, model = 'haiku' } = {}) {
  if (!spec) return null;
  const s = spec;
  spec = null;
  const t0 = Date.now();

  onStatus('Opening your site…');
  const draft = await s.design;
  if (!draft) return null;

  const id = `site-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const dir = path.join(SITES_DIR, id);
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, PLACEHOLDER_SRC), PLACEHOLDER_SVG);

  const writeStatus = (phase, label = null) => {
    try { fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ phase, total: 0, files: [], label })); } catch { }
  };
  const generator = `claude/${model} (speculative)`;
  const writeMeta = (extra) => fs.writeFileSync(path.join(dir, 'choices.json'), JSON.stringify({
    selections, model, generator, wildcards: s.wildcards, architecture: s.architecture,
    speculative: true, createdAt: new Date().toISOString(), ...extra,
  }, null, 2));

  fs.writeFileSync(path.join(dir, 'index.html'), injectLoader(draft, id));
  fs.writeFileSync(path.join(dir, 'preview.html'), draft);
  writeStatus('refining', 'Reviewing your choices…');
  writeMeta({ seconds: Math.round((Date.now() - t0) / 1000), refining: true });

  // background: refine from the post-snapshot choices, attach pre-gen assets
  (async () => {
    let html = draft;
    const deltas = CATEGORIES
      .filter((c) => JSON.stringify(selections[c.id] ?? null) !== JSON.stringify(s.snapshot[c.id] ?? null))
      .map((c) => ({ id: c.id, title: c.title, value: describeChoices(selections).split('\n').find((l) => l.startsWith(`- ${c.title}:`)) }));

    if (deltas.length) {
      const lines = deltas.map((d) => `Applying ${d.value ? d.value.replace(/^- /, '') : d.title}…`);
      let li = 0;
      writeStatus('refining', lines[0]);
      const ticker = setInterval(() => writeStatus('refining', lines[++li % lines.length]), 6000);
      try {
        const refined = await runCli('claude', `You designed the page below while the user was still choosing. Their FINAL choices:

${describeChoices(selections)}

Decided or changed after your draft:
${deltas.map((d) => d.value || `- ${d.title}`).join('\n')}

Update the page to honor every final choice — add or remove sections, adjust palette/type/layout as needed — while keeping the brand, the design language, and all <img src="${PLACEHOLDER_SRC}" data-image-prompt="..."> placeholders (retarget their prompts if needed). Output ONLY the complete HTML document, <!DOCTYPE html> through </html>. PRINT it as your response text — do not use tools or write files.

${html}`, extractHtml, model);
        if (refined) html = refined;
      } catch { /* keep the draft */ }
      clearInterval(ticker);
    }

    writeStatus('refining', 'Attaching generated images…');
    const files = (await Promise.race([s.assets, new Promise((r) => setTimeout(() => r([]), 120000))])) || [];
    const copied = [];
    files.filter(Boolean).forEach((rel) => {
      try {
        const name = `assets/img-${copied.length + 1}${path.extname(rel)}`;
        fs.copyFileSync(path.join(s.preDir, rel), path.join(dir, name));
        copied.push(name);
      } catch { /* skip broken file */ }
    });
    if (copied.length) {
      const parts = html.split(PLACEHOLDER_SRC);
      html = parts.map((p, i) => (i < parts.length - 1 ? p + copied[i % copied.length] : p)).join('');
    }

    fs.writeFileSync(path.join(dir, 'index.html'), html);
    fs.writeFileSync(path.join(dir, 'preview.html'), html);
    writeMeta({ seconds: Math.round((Date.now() - t0) / 1000), refining: false });
    writeStatus('done');
    try { fs.rmSync(s.preDir, { recursive: true, force: true }); } catch { }
  })().catch(() => writeStatus('done'));

  return { url: `/sites/${id}/`, id, generator, seconds: Math.round((Date.now() - t0) / 1000), imagesPending: true };
}

// ---------- stage 1 (fast tier): sectioned parallel design ----------
// One small shell call (tokens + nav + hero + footer + empty slots) paints
// fast; every section then generates concurrently and slots in as it lands.
// Wall-clock ≈ shell + slowest single section instead of one long write.

const SLOT_SPINNER = `<div data-slot-wait style="min-height:26vh;display:grid;place-items:center;opacity:.45">
<div style="width:26px;height:26px;border:3px solid #88888840;border-top-color:#888;border-radius:50%;animation:slotspin .9s linear infinite"></div>
<style>@keyframes slotspin{to{transform:rotate(360deg)}}</style></div>`;

function slotFor(name) { return `<!--SLOT:${name}-->`; }

function buildShellPrompt(selections, wildcards, sectionIds) {
  return `${DESIGN_SYSTEM_PROMPT}

---

You are generating the SHELL of a single-page website for a no-typing website builder. The user made these choices:

${describeChoices(selections)}

${wildcards.length ? `Creative moves to weave in: ${wildcards.join('; ')}.\n` : ''}Other calls will design the inner sections in parallel — you design everything else, and your CSS tokens are the contract they build on.

Output ONLY an HTML document containing:
1. <head> with Google Fonts links, a <style> holding the FULL design language: :root tokens (palette ramp as CSS variables, spacing, radii), reset, typography scale, nav styles, hero styles, footer styles, shared utility classes (.wrap, buttons).
2. In <head>, EXACTLY: <meta name="design-brief" content="BRAND: <name> | PALETTE: <3-5 exact hexes> | STYLE: <5-8 keywords>">
3. <body>: a nav, a poster-scale hero (h1 clamp(3.5rem,9vw,7rem), one specially treated word, invented brand + real copy; the hero MAY include one image placeholder: <img src="${PLACEHOLDER_SRC}" data-image-prompt="..." data-image-size="1536x1024" alt="...">), then EXACTLY these slot comments in this order, each on its own line:
${sectionIds.map((s) => slotFor(s)).join('\n')}
then a designed footer.
Keep it compact — no section content, the slots will be filled by others. Start with <!DOCTYPE html>, end with </html>, no commentary.`;
}

function buildSectionPrompt(shell, sectionId, selections) {
  return `A website shell was just designed (below). Design ONLY the "${sectionId}" section for it.

Rules:
- Match the shell's design language EXACTLY: use its :root CSS variables, fonts, and spacing scale. Read the design-brief meta for the vibe.
- Output ONLY: one <style> block whose rules are all scoped under .sec-${sectionId}, immediately followed by <section class="sec-${sectionId}">…</section>. No document wrapper, no commentary.
- Make it a designed scene, not a generic band: one dominant idea, varied internal layout, poster-scale where fitting.
- It may include 0-2 image placeholders: <img src="${PLACEHOLDER_SRC}" data-image-prompt="specific to this business" data-image-size="1024x1024" alt="...">
- Real copy for this business (choices: ${describeChoices(selections).replace(/\n/g, ' | ')}).

THE SHELL:
${shell}`;
}

function extractFragment(text) {
  const cleaned = text.replace(/```(html)?/g, '');
  const start = cleaned.search(/<style|<section/i);
  const end = cleaned.lastIndexOf('</section>');
  if (start < 0 || end <= start) return null;
  return cleaned.slice(start, end + '</section>'.length);
}

async function sectionedDesign(selections, wildcards, model, { streamPreview, writePreview, onStatus }) {
  const sectionIds = [].concat(selections.sections || []).filter(Boolean);
  if (!sectionIds.length) throw new Error('no sections chosen');

  onStatus('Designing the frame (nav + hero)…');
  const shell = await runCli('claude', buildShellPrompt(selections, wildcards, sectionIds), extractHtml, model, [], streamPreview);
  const missing = sectionIds.filter((s) => !shell.includes(slotFor(s)));
  if (missing.length) throw new Error(`shell missing slots: ${missing.join(',')}`);

  // shell paints immediately; pending slots show a subtle spinner
  const fills = {};
  const rendered = () => sectionIds.reduce(
    (doc, s) => doc.replace(slotFor(s), fills[s] || SLOT_SPINNER), shell);
  writePreview(rendered());

  onStatus(`Designing ${sectionIds.length} sections in parallel…`);
  let done = 0;
  await Promise.all(sectionIds.map(async (s) => {
    try {
      const frag = await runCli('claude', buildSectionPrompt(shell, s, selections), extractFragment, model)
        .catch(() => runCli('claude', buildSectionPrompt(shell, s, selections), extractFragment, model));
      fills[s] = frag;
    } catch {
      fills[s] = ''; // drop the section rather than fail the build
    }
    onStatus(`Section ready ${++done}/${sectionIds.length}…`);
    writePreview(rendered());
  }));

  return sectionIds.reduce((doc, s) => doc.replace(slotFor(s), fills[s] || ''), shell);
}

// ---------- stage 1: HTML design ----------

function describeChoices(selections) {
  return CATEGORIES.map((cat) => {
    const labels = [].concat(selections[cat.id] || [])
      .map((id) => {
        const opt = cat.options.find((o) => o.id === id);
        return opt ? `${opt.label}${opt.hint ? ` (${opt.hint})` : ''}` : id;
      })
      .join(', ');
    return `- ${cat.title}: ${labels || 'none picked'}`;
  }).join('\n');
}

function buildPrompt(selections, wildcards = [], architecture = null) {
  return `${architecture ? `YOUR PRIMARY DIRECTIVE — PAGE ARCHITECTURE. Before anything else, this is the page's skeleton; every other rule below serves it:
${architecture}
The default silhouette — evenly stacked full-width bands with a text-left/image-right split hero — is FORBIDDEN for this build. Plan the entire page around the architecture FIRST, then apply the design craft below to it.

---

` : ''}${DESIGN_SYSTEM_PROMPT}

---

You are generating a website for a no-typing website builder. The user made these choices:

${describeChoices(selections)}

Create a complete, polished, single-page website honoring every choice — but treat the choices as MOOD DIRECTION, not literal values. "Ocean" means a cool watery mood, not specific hexes: invent the exact palette ramp, font pairing, and layout interpretation fresh for THIS site, within the chosen direction. Two sites with the same choices should not look alike. Avoid the most-seen font pairing for the genre (e.g. Playfair Display + Lora for anything elegant) — reach for a sharper or more characterful counterpoint that still fits the direction.

${wildcards.length ? `MANDATORY CREATIVE MOVES for this build (non-negotiable, weave them in naturally):
${wildcards.map((w) => `- ${w}`).join('\n')}
` : ''}The page must have ONE memorable signature idea a designer would screenshot for a moodboard — a composition, motif, or interaction that isn't in any template.

STRUCTURE RULES (non-negotiable — pages of evenly stacked full-width bands fail review):
- At least two elements must cross a section boundary: negative margins (~-64 to -96px) with z-index so an image frame, card, or badge overlaps into the neighboring section.
- Section seams must be deliberate: either shaped SVG dividers (zigzag, scallop, arch, torn edge — 40-60px, filled with the next section's exact hex) or clean hard cuts — whichever the PAGE ARCHITECTURE calls for. If the architecture demands hard cuts (e.g. poster scenes), do NOT soften them with dividers.
- Never repeat the same section-header scaffolding (e.g. numeral + eyebrow + headline top-left) across sections — each section's title must be staged differently (vertical along an edge, full-width masthead, set inside the section's motif, etc.).
- Never place the same image file twice in adjacent or prominent slots; each slot gets a distinct asset (background crops of a distant section are the only acceptable reuse).
- Poster-scale display type: h1 at clamp(3.5rem, 9vw, 7rem) with one specially treated word (italic contrast face, gradient fill, or hand-drawn underline), plus one oversized typographic graphic element (a 8rem+ numeral, year, or word) somewhere on the page.
- Vary the vertical rhythm: section paddings must differ noticeably; at least one compact strip and one extra-tall scene.
- The signature element must survive on mobile — adapt it (horizontal variant, bottom bar, smaller), never display:none it away.
- No empty chrome: every decorative frame, strip, or grid cell must contain real content — reuse crops of your placeholder images (object-fit:cover on the same src) rather than shipping empty tinted boxes. A gallery section must display at least 4 image instances (crops/repeats of the placeholders are fine).
- Every claim in your design-brief meta must be verifiably implemented in the page (promise grain → ship the CSS grain; promise zigzag → ship the divider).
- Facts must be self-consistent: every number, year, and stat on the page must agree with the copy and each other (no "Est. 2013" next to "120 years"). Write stat values as plain text — no CSS counter tricks that can render broken numbers.

OVERRIDE to the PHOTOGRAPHY rule above: do NOT use LoremFlickr or any external image URL. Instead, everywhere the design calls for a photo or illustration, emit an image placeholder that a second pass will fill:
  <img src="${PLACEHOLDER_SRC}" data-image-prompt="detailed description of the desired image, specific to this business and section" data-image-size="1536x1024" alt="...">
Use data-image-size 1536x1024 for wide/hero shots, 1024x1536 for tall shots, 1024x1024 for square cards. Style these <img> tags fully (object-fit cover, aspect ratios, rounded corners, overlays) so the layout already looks intentional with the placeholder. Use 2 to 4 image placeholders where they genuinely elevate the design (a gallery/contact-sheet section may use more).
All data-image-prompt descriptions must describe ONE consistent photographic world: same era, same color grading (name the palette hexes in every prompt), same styling. A prompt that would return a generic stock photo (modern boho wedding, team-around-laptop) is wrong — restage the subject inside this brand's specific art-directed universe.

Hard requirements:
- Output ONLY the HTML document, starting with <!DOCTYPE html> and ending with </html>. No markdown fences, no commentary before or after.
- PRINT the document as your response text. Do NOT use tools, do NOT create or write files, do NOT ask questions — your text response IS the deliverable.
- In <head>, include EXACTLY this meta tag describing your final design so the image pass can match it:
  <meta name="design-brief" content="BRAND: <name> | PALETTE: <the 3-5 exact hex values you used> | STYLE: <5-8 keywords capturing the visual language>">
- Single self-contained file: all CSS in <style> tags, any JS inline. The only external resources allowed are Google Fonts <link> tags.
- STREAMING ORDER — the document renders live in front of the user while you write it, so structure for progressive rendering: the <head> <style> holds ONLY the base layer (tokens/variables, reset, typography, nav and hero styles). Open <body> and write the nav and hero markup IMMEDIATELY after. Every later section is preceded by its own compact <style> block styling just that section. Never hold the whole stylesheet hostage at the top — the user must see the finished hero within the first moments of the stream.
- Invent a fitting fictional brand name and realistic copy matching the site type and vibe. Never use lorem ipsum.
- Include a nav, a hero, one section per chosen section option, and a footer.
- Make it responsive and visually striking — this is a demo of what AI can build.${process.env.EXTRA_DESIGN_NOTES ? `

ADDITIONAL ART DIRECTION (from design review, follow strictly):
${process.env.EXTRA_DESIGN_NOTES}` : ''}`;
}

// Stage 3: capture the real render and have claude view it — proportion-level
// flaws survive every text rule because the designer never sees the page.
// Iterates screenshot -> fix -> re-screenshot (POLISH_ROUNDS, default 2);
// the model outputs SHIP-IT instead of HTML when the render is clean.
async function visualPolish(html, dir, model, onStatus) {
  const rounds = Math.max(1, Number(process.env.POLISH_ROUNDS || 2));
  const desktop = path.join(dir, 'render.png');
  const mobile = path.join(dir, 'render-mobile.png');

  for (let round = 1; round <= rounds; round++) {
    // a failed round must never lose earlier rounds' fixes — keep best html
    try {
      fs.writeFileSync(path.join(dir, 'index.html'), html);
      await capture(dir, desktop, 1440, 900);
      await capture(dir, mobile, 390, 844);

      const out = await runCli('claude', polishPrompt(html, desktop, mobile, round, rounds), polishExtract, model, ['--allowedTools', 'Read']);
      if (out === 'SHIP') {
        onStatus(`Render approved on polish round ${round}`);
        return html; // render.png already matches this html
      }
      html = out;
      onStatus(`Visual fixes applied (round ${round}/${rounds})`);
    } catch (err) {
      onStatus(`Polish round ${round} skipped (${err.message})`);
      break;
    }
  }
  // final captures so render.png always matches the shipped page
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  await capture(dir, desktop, 1440, 900).catch(() => {});
  await capture(dir, mobile, 390, 844).catch(() => {});
  return html;
}

function capture(dir, out, w, h) {
  return new Promise((resolve, reject) => {
    const child = spawn('node', [path.join(__dirname, '..', 'scripts', 'screenshot.js'), path.join(dir, 'index.html'), out, String(w), String(h)], { stdio: 'ignore' });
    const t = setTimeout(() => { child.kill(); reject(new Error('screenshot timed out')); }, 120000);
    child.on('close', (c) => { clearTimeout(t); c === 0 ? resolve() : reject(new Error('screenshot failed')); });
    child.on('error', (e) => { clearTimeout(t); reject(e); });
  });
}

// SHIP-IT (clean render) or the revised document.
function polishExtract(text) {
  const html = extractHtml(text);
  if (html) return html;
  return /\bSHIP-IT\b/.test(text) ? 'SHIP' : null;
}

function polishPrompt(html, desktop, mobile, round, rounds) {
  return `You designed the single-page website below. Full-page screenshots of its ACTUAL RENDER:
- Desktop (1440px): ${desktop}
- Mobile (390px): ${mobile}

View BOTH screenshots with the Read tool FIRST (this is polish round ${round} of up to ${rounds}). Then fix what you can SEE is wrong — the flaws that never show in code:
- dead/empty zones where content floats in too much background, or a panel with a visibly unfilled area
- ghost/watermark type so faint it effectively doesn't exist (raise opacity until it clearly reads) — and gradients on key words that fade to a weak color exactly where the emphasis should land
- sections that render as generic template moments: uniform card grids, symmetric two-column blocks, identical bordered boxes — recompose them as editorial/typographic layouts
- broken proportions: images too small for their role, frame-within-frame double-framing, cramped or bloated spacing, headlines that don't dominate their scene
- factual glitches visible in the render: broken or contradictory numbers/stats, duplicated images in nearby slots
- repeated facts must have one source of truth: cross-check every summary line against its detail table (hours in the hero vs the hours table, prices, dates, counts) and fix whichever is wrong
- text overlays that swallow a small photo: if a cell under ~300px pairs a full-bleed scrim with text, restage it (caption outside the image, price chip in a corner) so the photograph reads
- caption/image mismatches: if an image visibly contradicts its caption or context (a dining room labeled as a dish), re-map images between slots or rewrite the caption so every pairing is truthful; if the same image appears twice, keep it only in its best slot and restage the other slot without it
- captions or labels clipped/covered by overlapping neighbors — re-space so every caption reads
- ON MOBILE: the signature motif must still be present (adapted, never gone), text must not overflow or crush, and stacked sections must keep distinct identities

Rules: keep the brand, copy, palette, fonts, all <img> tags with their current src values (the real generated images), and the design-brief meta. Recompose layout and styling only.

If — and only if — both renders are genuinely clean and a working designer would save this page to a moodboard as-is, output exactly the single line: SHIP-IT
Otherwise output ONLY the complete improved HTML document, starting with <!DOCTYPE html> and ending with </html>. No commentary.

${html}`;
}

// Judges hard-fail any page that still shows the gray placeholder. If some
// image slots failed to generate, reuse an already-generated image for them
// (a repeated on-palette crop beats an empty box every time).
function scrubPlaceholders(html, dir) {
  if (!html.includes(PLACEHOLDER_SRC)) return html;
  const generated = fs.readdirSync(path.join(dir, 'assets'))
    .filter((f) => /^img-\d+\.(png|svg)$/.test(f))
    .map((f) => `assets/${f}`);
  if (!generated.length) return html;
  let n = 0;
  return html.split(PLACEHOLDER_SRC).reduce((acc, part, i) =>
    i === 0 ? part : `${acc}${generated[n++ % generated.length]}${part}`);
}

// Stage 1.5: strict compliance audit against the drawn architecture.
function revisePrompt(html, architecture) {
  return `You are auditing a single-page website you just designed against its mandatory PAGE ARCHITECTURE:

${architecture}

THE AUDIT — check every item; drafts habitually violate several:
1. SKELETON: does the page truly implement the architecture? Telltale failures: a text-left/image-right split hero, evenly stacked full-width padded bands, sections that are padding-driven bands instead of the architecture's scenes.
2. SEAMS: if the architecture demands hard cuts, there must be ZERO shaped/wave/zigzag SVG dividers — delete any you find and let backgrounds cut directly.
3. HEADERS: no two sections may open with the same title scaffolding (e.g. eyebrow-over-headline). Restage each section title differently — vertical along an edge, full-width masthead, set inside the section's motif, watermark-as-title.
4. SAMENESS: no two sections may share the same internal grid; every section needs one dominant idea at poster scale.
5. IMAGES: no image file may appear twice in adjacent or prominent slots; each <img data-image-prompt> keeps its prompt, and prompts must all describe one consistent photographic world.
6. MOTIF: whatever signature motif the design-brief meta announces must recur at least three times across the page, not appear once and vanish.

Fix EVERY violation you find by restructuring layout, not by deleting content. Keep the brand, copy, palette, fonts, design-brief meta tag, and ALL <img data-image-prompt> placeholders (same count, same prompts). If — rare — nothing violates, improve the two weakest sections' composition instead.

Output ONLY the complete revised HTML document, starting with <!DOCTYPE html> and ending with </html>. No commentary. PRINT it as your response text — do not use tools or write files.

${html}`;
}

// The design brief stage 1 embeds in <head>, fed to the image pass so assets
// match the site's actual palette and style.
function parseDesignBrief(html) {
  const m = html.match(/<meta name="design-brief" content="([^"]+)"/);
  return m ? m[1] : null;
}

// ---------- stage 2: fill image placeholders ----------

function parsePlaceholders(html) {
  const tags = html.match(/<img\b[^>]*data-image-prompt="[^"]+"[^>]*>/g) || [];
  return tags.map((tag) => ({
    prompt: tag.match(/data-image-prompt="([^"]+)"/)[1],
    size: (tag.match(/data-image-size="([^"]+)"/) || [])[1] || '1536x1024',
  }));
}

async function fillImagePlaceholders(html, dir, backend, model, brief, onStatus, onPartial = null, shouldStop = null) {
  const placeholders = parsePlaceholders(html);
  if (!placeholders.length) return html;
  if (brief) placeholders.forEach((p) => (p.brief = brief));

  // Placeholder tags and placeholder srcs appear in the same document order:
  // swap the nth src for the nth generated file.
  const applyFiles = (files) => {
    const parts = html.split(PLACEHOLDER_SRC);
    return parts
      .map((part, i) => (i < parts.length - 1 ? part + (files[i] || PLACEHOLDER_SRC) : part))
      .join('');
  };
  // each finished image pops into the live preview immediately
  const onFile = onPartial ? (files) => onPartial(applyFiles(files), files) : null;

  const imgBackend = (process.env.IMG_BACKEND || 'codex').toLowerCase();
  let files = [];
  try {
    if (imgBackend === 'codex') {
      onStatus(`Generating ${placeholders.length} images with codex…`);
      files = await codexImages(placeholders, dir, onStatus, onFile, shouldStop);
    } else if (imgBackend === 'cli') {
      onStatus(`Drawing ${placeholders.length} images with ${backend} (${model})…`);
      files = await cliSvgImages(placeholders, dir, backend, model, onFile, shouldStop);
    } else if (imgBackend === 'openai') {
      files = await openaiImages(placeholders, dir, onStatus);
    } else {
      return html; // IMG_BACKEND=none — keep placeholders
    }
  } catch (err) {
    onStatus(`Image pass failed (${err.message}), keeping placeholders`);
    return html;
  }

  return applyFiles(files);
}

// One CLI call per image, a few in parallel — a single call drawing every
// image blows the timeout. A failed image keeps its placeholder.
async function cliSvgImages(placeholders, dir, backend, model, onFile = null, shouldStop = null) {
  const files = new Array(placeholders.length).fill(null);
  let queue = placeholders.map((_, i) => i);
  async function worker() {
    while (queue.length) {
      if (shouldStop && shouldStop()) return;
      const i = queue.shift();
      const p = placeholders[i];
      const prompt = `Create one premium SVG artwork for a website: ${p.prompt}

Rules:
- viewBox aspect ratio ${p.size.replace('x', ':')}.${p.brief ? `
- It MUST match the site it lives in — design brief: ${p.brief}. Use only colors harmonious with that palette.` : ''}
- Rich, layered, editorial flat-illustration style: depth via overlapping shapes, gradients, and texture — never a single flat rectangle or clip-art.
- Self-contained <svg> document with xmlns, no external references, no <text> unless the description asks for it.
- Output ONLY the <svg>…</svg> document. No markdown fences, no commentary.`;
      try {
        const svg = await runCli(backend, prompt, extractSvg, model);
        const file = `assets/img-${i + 1}.svg`;
        fs.writeFileSync(path.join(dir, file), svg);
        files[i] = file;
        if (onFile) onFile(files);
      } catch { /* keep placeholder for this slot */ }
    }
  }
  const runWorkers = () =>
    Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
  await runWorkers();
  queue = files.flatMap((f, i) => (f ? [] : [i])); // one retry for failed slots
  if (queue.length) await runWorkers();
  if (!files.some(Boolean)) throw new Error('all image calls failed');
  return files;
}

function extractSvg(text) {
  const match = text.match(/<svg[\s\S]*<\/svg>/);
  return match ? match[0] : null;
}

// Prompt codex (agentically, with write access to the site dir) to produce
// each image file and print its path; we parse the path and verify the file.
// codex decides how to make the image (SVG, or a script that renders one).
async function codexImages(placeholders, dir, onStatus, onFile = null, shouldStop = null) {
  const files = new Array(placeholders.length).fill(null);
  let queue = placeholders.map((_, i) => i);
  let done = 0;
  async function worker() {
    while (queue.length) {
      if (shouldStop && shouldStop()) return;
      const i = queue.shift();
      const p = placeholders[i];
      const rel = `assets/img-${i + 1}.png`;
      const prompt = `Use your image generation tool to create one real image for a website, then place the file in this project directory.

Image to generate: ${p.prompt}
Aspect ratio: ${p.size.replace('x', ':')} (wide 1536x1024, tall 1024x1536, or square 1024x1024).
${p.brief ? `The image MUST match the site it lives in — design brief: ${p.brief}. The image's color grading must harmonize with that palette.` : ''}
Do not render any text, signage, dates, or numbers in the image unless the description explicitly asks for them — invented in-scene text contradicts the site's copy.

After generating, copy/save the generated image file to exactly "${rel}" inside the working directory (create nothing else, touch no other file). When finished, print exactly one line: "IMAGE_PATH: ${rel}"

If your image generation tool is unavailable, instead hand-author a rich layered SVG illustration and save it as "assets/img-${i + 1}.svg", printing that path instead.`;
      try {
        const out = await runCodexInDir(dir, prompt);
        const rel2 = (out.match(/IMAGE_PATH:\s*(\S+)/) || [])[1] || rel;
        if (fs.existsSync(path.join(dir, rel2))) {
          files[i] = rel2;
          onStatus(`Generated image ${++done}/${placeholders.length}…`);
          if (onFile) onFile(files);
        }
      } catch { /* keep placeholder for this slot */ }
    }
  }
  const runWorkers = () => Promise.all(Array.from({ length: Math.min(2, queue.length) }, worker));
  await runWorkers();
  queue = files.flatMap((f, i) => (f ? [] : [i])); // retry failed slots once —
  if (queue.length && !(shouldStop && shouldStop())) await runWorkers();            // a reused image reads as a dupe
  if (!files.some(Boolean)) throw new Error('all codex image calls failed');
  return files;
}

// codex runs its own GPT models — CODEX_MODEL overrides, else the account
// default. Never the Claude speed alias.
function codexModelArgs() {
  return process.env.CODEX_MODEL ? ['--model', process.env.CODEX_MODEL] : [];
}

function runCodexInDir(dir, prompt) {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  const args = ['exec', '--skip-git-repo-check', '--sandbox', 'workspace-write', '--cd', dir, ...codexModelArgs(), prompt];
  return new Promise((resolve, reject) => {
    const child = spawn('codex', args, { stdio: ['ignore', 'pipe', 'pipe'], env });
    let out = '';
    let errOut = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('codex timed out')); }, TIMEOUT_MS);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (errOut += d));
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (out.includes('IMAGE_PATH:') || code === 0) return resolve(out);
      reject(new Error(`exit ${code}: ${errOut.slice(0, 160)}`));
    });
  });
}

// Optional: real photos via a GPT image API (see lib/images.js for config).
async function openaiImages(placeholders, dir, onStatus) {
  const files = [];
  for (let i = 0; i < placeholders.length; i++) {
    onStatus(`Creating image ${i + 1}/${placeholders.length}…`);
    const buf = await generateImage(placeholders[i].prompt, placeholders[i].size);
    const file = `assets/img-${i + 1}.png`;
    fs.writeFileSync(path.join(dir, file), buf);
    files.push(file);
  }
  return files;
}

// ---------- CLI plumbing ----------

// Runs the coding CLI headlessly and returns extract(stdout); rejects if the
// CLI errors, times out, or extract() finds nothing.
function runCli(backend, prompt, extract = extractHtml, model = 'haiku', extraArgs = [], onChunk = null) {
  // The speed alias (haiku/sonnet/opus) is Claude-only; codex gets its own
  // GPT model via CODEX_MODEL or its account default.
  const cmd = backend === 'codex'
    ? { bin: 'codex', args: ['exec', '--skip-git-repo-check', ...codexModelArgs(), prompt] }
    : {
      bin: 'claude',
      // Design calls must PRINT their document — without this, haiku
      // sometimes tries to Write the HTML to a file, stalls on headless
      // permissions, and returns a question instead of the page. Calls that
      // legitimately need tools (visual polish) pass their own allowlist.
      args: ['-p', prompt, '--model', model, '--output-format', 'text',
        ...(extraArgs.length ? extraArgs : ['--disallowedTools', '*'])],
    };

  // A stale/invalid ANTHROPIC_API_KEY in the shell overrides the CLI's own
  // login and breaks headless calls — let the CLI use its stored auth.
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;

  return new Promise((resolve, reject) => {
    const child = spawn(cmd.bin, cmd.args, { stdio: ['ignore', 'pipe', 'pipe'], env });
    let out = '';
    let errOut = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`timed out after ${TIMEOUT_MS / 1000}s`));
    }, TIMEOUT_MS);

    child.stdout.on('data', (d) => { out += d; if (onChunk) onChunk(out); });
    child.stderr.on('data', (d) => (errOut += d));
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const result = extract(out);
      if (result) return resolve(result);
      reject(new Error(code !== 0 ? `exit ${code}: ${errOut.slice(0, 200)}` : 'no usable output'));
    });
  });
}

// Both CLIs may wrap output in fences or prepend log lines; grab the document.
function extractHtml(text) {
  const start = text.search(/<!doctype html/i);
  const end = text.toLowerCase().lastIndexOf('</html>');
  if (start === -1 || end === -1 || end < start) return null;
  return text.slice(start, end + '</html>'.length);
}

module.exports = {
  generateSite, fillImagePlaceholders, visualPolish, buildPrompt,
  speculativeStart, speculativeFinish, speculativeDiscard,
  SITES_DIR,
};
