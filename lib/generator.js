// Turns a set of choices into a single-page website.
//
// Backends (env GEN_BACKEND): 'claude' (default), 'codex', 'mock'.
// 'claude'/'codex' shell out to the locally installed CLI in non-interactive
// mode and extract the HTML document from stdout. If the CLI fails or times
// out we fall back to the deterministic mock so the flow never dead-ends.

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { CATEGORIES } = require('./schema');
const { mockSite } = require('./mock-site');
const { DESIGN_SYSTEM_PROMPT } = require('./design-prompt');

const SITES_DIR = path.join(__dirname, '..', 'sites');
const TIMEOUT_MS = Number(process.env.GEN_TIMEOUT_MS || 300000);

async function generateSite(selections, { onStatus = () => {} } = {}) {
  const backend = (process.env.GEN_BACKEND || 'claude').toLowerCase();
  const id = `site-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const dir = path.join(SITES_DIR, id);
  fs.mkdirSync(dir, { recursive: true });

  let html = null;
  let generator = backend;

  if (backend !== 'mock') {
    try {
      onStatus(`Asking ${backend} to build your site…`);
      html = await runCli(backend, buildPrompt(selections));
    } catch (err) {
      onStatus(`${backend} failed (${err.message}), using built-in generator`);
      html = null;
    }
  }
  if (!html) {
    generator = backend === 'mock' ? 'mock' : `mock (fallback from ${backend})`;
    html = mockSite(selections);
  }

  fs.writeFileSync(path.join(dir, 'index.html'), html);
  fs.writeFileSync(
    path.join(dir, 'choices.json'),
    JSON.stringify({ selections, generator, createdAt: new Date().toISOString() }, null, 2)
  );
  return { url: `/sites/${id}/`, id, generator };
}

function describeChoices(selections) {
  return CATEGORIES.map((cat) => {
    const picked = [].concat(selections[cat.id] || []);
    const labels = picked
      .map((id) => {
        const opt = cat.options.find((o) => o.id === id);
        return opt ? `${opt.label}${opt.hint ? ` (${opt.hint})` : ''}` : id;
      })
      .join(', ');
    return `- ${cat.title}: ${labels || 'none picked'}`;
  }).join('\n');
}

function buildPrompt(selections) {
  return `${DESIGN_SYSTEM_PROMPT}

---

You are generating a website for a no-typing website builder. The user made these choices:

${describeChoices(selections)}

Create a complete, polished, single-page website honoring every choice. The chosen color palette, typography style, vibe, and layout OVERRIDE any generic preferences above — interpret them through the design craft rules.

Hard requirements:
- Output ONLY the HTML document, starting with <!DOCTYPE html> and ending with </html>. No markdown fences, no commentary before or after.
- Single self-contained file: all CSS in a <style> tag, any JS inline. The only external resources allowed are Google Fonts <link> tags and LoremFlickr photo URLs as described above.
- Invent a fitting fictional brand name and realistic copy matching the site type and vibe. Never use lorem ipsum.
- Include a nav, a hero, one section per chosen section option, and a footer.
- Make it responsive and visually striking — this is a demo of what AI can build.`;
}

function runCli(backend, prompt) {
  const cmd = backend === 'codex'
    ? { bin: 'codex', args: ['exec', '--skip-git-repo-check', prompt] }
    : { bin: 'claude', args: ['-p', prompt, '--output-format', 'text'] };

  return new Promise((resolve, reject) => {
    // A stale/invalid ANTHROPIC_API_KEY in the shell overrides the CLI's own
    // login and breaks headless calls — let the CLI use its stored auth.
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    const child = spawn(cmd.bin, cmd.args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
    });
    let out = '';
    let errOut = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`timed out after ${TIMEOUT_MS / 1000}s`));
    }, TIMEOUT_MS);

    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (errOut += d));
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const html = extractHtml(out);
      if (html) return resolve(html);
      reject(new Error(code !== 0 ? `exit ${code}: ${errOut.slice(0, 200)}` : 'no HTML in output'));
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

module.exports = { generateSite, buildPrompt, SITES_DIR };
