// Deterministic template-assembly generator: maps choices straight to a
// finished single-page site. Used when GEN_BACKEND=mock or as the fallback
// when the CLI generator fails, so the wizard always produces something.

const PALETTES = {
  ocean:  { bg: '#0a2540', accent: '#1b6ca8', light: '#7fd1e0', text: '#eaf6fa' },
  sunset: { bg: '#2d1b3d', accent: '#e85d47', light: '#ffb677', text: '#fdf0e7' },
  forest: { bg: '#1a2f23', accent: '#4a7c59', light: '#d9c5a0', text: '#f0ede4' },
  mono:   { bg: '#111111', accent: '#555555', light: '#f2f2f2', text: '#fafafa' },
  candy:  { bg: '#7c5cbf', accent: '#f78fb3', light: '#a8e6cf', text: '#fff5fb' },
};

const FONTS = {
  modernSans:  { link: 'Inter:wght@400;700;900', heading: "'Inter', sans-serif", body: "'Inter', sans-serif" },
  classicSerif:{ link: 'Playfair+Display:wght@400;700&family=Lora', heading: "'Playfair Display', serif", body: "'Lora', serif" },
  mono:        { link: 'JetBrains+Mono:wght@400;700', heading: "'JetBrains Mono', monospace", body: "'JetBrains Mono', monospace" },
  rounded:     { link: 'Nunito:wght@400;700;900', heading: "'Nunito', sans-serif", body: "'Nunito', sans-serif" },
  displayMix:  { link: 'Bebas+Neue&family=Lora', heading: "'Bebas Neue', sans-serif", body: "'Lora', serif" },
};

const BRANDS = {
  portfolio:  { name: 'Studio Nova', tag: 'Design that speaks before you do.' },
  restaurant: { name: 'The Copper Spoon', tag: 'Honest food, warm light, good company.' },
  startup:    { name: 'Loopwire', tag: 'Automate the busywork. Keep the spark.' },
  photography:{ name: 'Halftone & Light', tag: 'Moments, kept forever.' },
  blog:       { name: 'Margin Notes', tag: 'Small essays on big questions.' },
};

const SECTION_COPY = {
  about:        { title: 'About', body: 'We started with a simple idea: do fewer things, but do them beautifully. Years later, that is still the whole plan.' },
  gallery:      { title: 'Selected Work', body: 'A rotating selection of recent projects, each one a small obsession.' },
  services:     { title: 'What We Offer', body: 'Clear packages, honest pricing, and no surprises at the end.' },
  testimonials: { title: 'Kind Words', body: '“Working with them felt effortless — the result exceeded everything we hoped for.” — A very happy client' },
  contact:      { title: 'Get In Touch', body: 'The door is always open. Reach out and we will get back within a day.' },
  faq:          { title: 'FAQ', body: 'Everything you wanted to ask but did not have a text box for.' },
};

const VIBE_CSS = {
  minimal: 'letter-spacing:.01em;',
  playful: '--radius:24px;',
  elegant: 'letter-spacing:.06em;',
  bold:    '--radius:0px; text-transform:uppercase;',
  retro:   '--radius:4px;',
};

function mockSite(selections) {
  const pal = PALETTES[selections.palette] || PALETTES.ocean;
  const font = FONTS[selections.fonts] || FONTS.modernSans;
  const brand = BRANDS[selections.siteType] || BRANDS.startup;
  const vibe = selections.vibe || 'minimal';
  const layout = selections.layout || 'singleColumn';
  const sections = (selections.sections || []).map((id) => SECTION_COPY[id]).filter(Boolean);

  const grid = layout === 'heroGrid' || layout === 'magazine';
  const split = layout === 'split';
  const card = layout === 'centeredCard';

  const sectionHtml = sections
    .map(
      (s) => `
    <section>
      <h2>${s.title}</h2>
      <p>${s.body}</p>
    </section>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${brand.name}</title>
<link href="https://fonts.googleapis.com/css2?family=${font.link}&display=swap" rel="stylesheet">
<style>
  :root { --radius: 12px; --bg:${pal.bg}; --accent:${pal.accent}; --light:${pal.light}; --text:${pal.text}; }
  * { margin:0; box-sizing:border-box; }
  body { background:var(--bg); color:var(--text); font-family:${font.body}; line-height:1.7; ${VIBE_CSS[vibe] || ''} }
  h1,h2 { font-family:${font.heading}; line-height:1.15; }
  header { display:flex; justify-content:space-between; align-items:center; padding:1.2rem 6vw; }
  header .logo { font-family:${font.heading}; font-weight:700; font-size:1.2rem; }
  nav a { color:var(--light); text-decoration:none; margin-left:1.4rem; font-size:.95rem; }
  .hero { ${split ? 'display:grid; grid-template-columns:1fr 1fr; align-items:center; gap:4vw;' : 'text-align:center;'}
    padding:${card ? '4rem 6vw' : '16vh 6vw'}; }
  .hero-inner { ${card ? 'background:rgba(255,255,255,.06); border-radius:var(--radius); padding:4rem 3rem; max-width:640px; margin:0 auto; box-shadow:0 30px 80px rgba(0,0,0,.35);' : ''} }
  .hero h1 { font-size:clamp(2.4rem,6vw,4.5rem); margin-bottom:1rem; }
  .hero p { font-size:1.2rem; color:var(--light); }
  .hero .blob { ${split ? '' : 'display:none;'} width:100%; aspect-ratio:1; border-radius:50%;
    background:radial-gradient(circle at 30% 30%, var(--light), var(--accent) 60%, transparent 75%); filter:blur(2px); }
  .cta { display:inline-block; margin-top:2rem; background:var(--accent); color:var(--text);
    padding:.9rem 2.2rem; border-radius:var(--radius); text-decoration:none; font-weight:700; }
  main { ${grid ? 'display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:1.5rem;' : 'max-width:760px; margin:0 auto;'} padding:4rem 6vw; }
  section { background:rgba(255,255,255,.05); border-radius:var(--radius); padding:2.2rem;
    ${grid ? '' : 'margin-bottom:1.5rem;'} border:1px solid rgba(255,255,255,.08); }
  section h2 { color:var(--light); margin-bottom:.7rem; font-size:1.6rem; }
  footer { text-align:center; padding:3rem 6vw; color:var(--light); opacity:.7; font-size:.9rem; }
</style>
</head>
<body>
  <header>
    <div class="logo">${brand.name}</div>
    <nav>${sections.map((s) => `<a href="#">${s.title}</a>`).join('')}</nav>
  </header>
  <div class="hero">
    <div class="hero-inner">
      <h1>${brand.name}</h1>
      <p>${brand.tag}</p>
      <a class="cta" href="#">Explore</a>
    </div>
    <div class="blob"></div>
  </div>
  <main>${sectionHtml || '<section><h2>Welcome</h2><p>More coming soon.</p></section>'}</main>
  <footer>Built with choices, not keystrokes · ${brand.name}</footer>
</body>
</html>`;
}

module.exports = { mockSite };
