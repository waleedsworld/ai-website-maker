// Pure-ANSI terminal UI primitives — colors, boxes, gradients, bars, spinners.
//
// Zero dependencies on purpose: this repo ships no bundler and no build step,
// so the TUI stays in the same plain-Node spirit as the rest of the codebase.
// Everything here is a pure string helper (no I/O), which keeps the renderer
// in cli.js trivial to snapshot-test (see `node cli.js --demo`).

const USE_COLOR =
  process.env.NO_COLOR == null &&
  process.env.TERM !== 'dumb' &&
  (process.stdout.isTTY || process.env.FORCE_COLOR != null);

const ESC = '\x1b[';
const rgb = (r, g, b) => (USE_COLOR ? `${ESC}38;2;${r};${g};${b}m` : '');
const bgRgb = (r, g, b) => (USE_COLOR ? `${ESC}48;2;${r};${g};${b}m` : '');
const code = (n) => (USE_COLOR ? `${ESC}${n}m` : '');

const RESET = code(0);
const BOLD = code(1);
const DIM = code(2);
const ITALIC = code(3);
const UNDERLINE = code(4);

// Brand palette, mirrored from public/style.css so web + terminal feel like
// one product.
const C = {
  accent: [124, 92, 255],
  accent2: [176, 130, 255],
  yes: [0, 212, 170],
  no: [232, 93, 71],
  gold: [255, 182, 119],
  text: [230, 237, 243],
  dim: [139, 148, 158],
  line: [45, 51, 59],
  panel: [22, 27, 34],
};

const paint = (str, c, extra = '') => `${extra}${rgb(...c)}${str}${RESET}`;
const accent = (s) => paint(s, C.accent, BOLD);
const yes = (s) => paint(s, C.yes, BOLD);
const no = (s) => paint(s, C.no, BOLD);
const gold = (s) => paint(s, C.gold);
const dim = (s) => paint(s, C.dim);
const bold = (s) => `${BOLD}${s}${RESET}`;

// Visible length: strip ANSI so box math stays correct.
const bare = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const vlen = (s) => [...bare(s)].length;
const pad = (s, w) => s + ' '.repeat(Math.max(0, w - vlen(s)));
const padStart = (s, w) => ' '.repeat(Math.max(0, w - vlen(s))) + s;
const center = (s, w) => {
  const gap = Math.max(0, w - vlen(s));
  const left = Math.floor(gap / 2);
  return ' '.repeat(left) + s + ' '.repeat(gap - left);
};

// Linear interpolate a channel across a gradient for the wordmark.
function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}
function gradient(str, from, to) {
  if (!USE_COLOR) return str;
  const chars = [...str];
  return chars
    .map((ch, i) => {
      const t = chars.length > 1 ? i / (chars.length - 1) : 0;
      return paint(ch, [lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t)]);
    })
    .join('');
}

// Rounded box around pre-wrapped lines. `title` sits in the top border.
function box(lines, { width, title = '', color = C.line, padX = 2 } = {}) {
  const bodyW = width - 2;
  const b = (s) => paint(s, color);
  const top = title
    ? b('╭─ ') + accent(title) + b(' ' + '─'.repeat(Math.max(0, bodyW - vlen(title) - 4)) + '╮')
    : b('╭' + '─'.repeat(bodyW) + '╮');
  const bottom = b('╰' + '─'.repeat(bodyW) + '╯');
  const rows = lines.map((ln) => b('│') + ' '.repeat(padX) + pad(ln, bodyW - padX * 2) + b('│'));
  return [top, ...rows, bottom].join('\n');
}

// A horizontal progress/segment bar: filled vs remaining, with an optional
// distinct "current" segment.
function segbar(total, doneCount, current = -1, width = 42) {
  const cell = Math.max(2, Math.floor(width / total) - 1);
  const seg = '━'.repeat(cell);
  const parts = [];
  for (let i = 0; i < total; i++) {
    if (i < doneCount) parts.push(paint(seg, C.yes));
    else if (i === current) parts.push(paint(seg, C.accent));
    else parts.push(paint(seg, C.line));
  }
  return parts.join(paint('·', C.line));
}

function ratioBar(fraction, width = 32) {
  const filled = Math.round(Math.min(1, Math.max(0, fraction)) * width);
  return (
    paint('█'.repeat(filled), C.accent) +
    paint('░'.repeat(width - filled), C.line)
  );
}

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const spinner = (frame) => accent(SPINNER[frame % SPINNER.length]);

// Word-wrap plain text (no ANSI inside) to a width.
function wrap(text, width) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > width) {
      if (cur) lines.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

// Render 2..3 hex colors as filled terminal swatch blocks.
function swatchRow(hexes) {
  return hexes
    .map((h) => {
      const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(h);
      if (!m) return '';
      const [r, g, bl] = [1, 2, 3].map((i) => parseInt(m[i], 16));
      return `${bgRgb(r, g, bl)}   ${RESET}`;
    })
    .join(' ');
}

// Screen control
const clear = () => (USE_COLOR ? '\x1b[2J\x1b[3J\x1b[H' : '\n');
const home = () => (USE_COLOR ? '\x1b[H' : '');
const hideCursor = () => (USE_COLOR ? '\x1b[?25l' : '');
const showCursor = () => (USE_COLOR ? '\x1b[?25h' : '');
const altScreen = () => (USE_COLOR ? '\x1b[?1049h' : '');
const mainScreen = () => (USE_COLOR ? '\x1b[?1049l' : '');
const clearLine = () => (USE_COLOR ? '\x1b[2K\r' : '\r');

module.exports = {
  USE_COLOR,
  C,
  RESET, BOLD, DIM, ITALIC, UNDERLINE,
  rgb, bgRgb, code, paint,
  accent, accent2: (s) => paint(s, C.accent2), yes, no, gold, dim, bold,
  gradient, box, segbar, ratioBar, spinner, SPINNER,
  wrap, swatchRow, vlen, pad, padStart, center, bare,
  clear, home, hideCursor, showCursor, altScreen, mainScreen, clearLine,
};
