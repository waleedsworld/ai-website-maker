// Aggregates every generated site's choices.json into dashboard-ready stats.
// Pure and side-effect free: takes the raw site records the /api/sites route
// already reads from disk and returns counts, rankings, and a daily timeline.
// Powers the /insights.html page — see server.js `/api/insights`.

const { CATEGORIES } = require('./schema');

// categoryId -> { optionId -> human label }, so stored ids become readable.
const LABELS = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, Object.fromEntries(c.options.map((o) => [o.id, o.label]))])
);

function labelFor(catId, optId) {
  return (LABELS[catId] && LABELS[catId][optId]) || optId;
}

// Sort an id->count map into a descending [{ id, label, count }] ranking.
function rank(catId, counts) {
  return Object.entries(counts)
    .map(([id, count]) => ({ id, label: labelFor(catId, id), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function computeInsights(sites = []) {
  const real = sites.filter((s) => s && s.selections && !s.speculative);

  const categories = CATEGORIES.map((cat) => {
    const counts = {};
    for (const s of real) {
      for (const optId of [].concat(s.selections[cat.id] || [])) {
        counts[optId] = (counts[optId] || 0) + 1;
      }
    }
    return { id: cat.id, title: cat.title, multi: !!cat.multi, options: rank(cat.id, counts) };
  });

  // Model + generator-family usage.
  const models = {};
  const generators = {};
  const durations = [];
  const timeline = {}; // YYYY-MM-DD -> count
  for (const s of real) {
    if (s.model) models[s.model] = (models[s.model] || 0) + 1;
    if (s.generator) {
      const fam = String(s.generator).split(/[\/ ]/)[0];
      generators[fam] = (generators[fam] || 0) + 1;
    }
    if (typeof s.seconds === 'number' && s.seconds >= 0) durations.push(s.seconds);
    if (s.createdAt) {
      const day = String(s.createdAt).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) timeline[day] = (timeline[day] || 0) + 1;
    }
  }

  // The single most common (siteType · vibe · palette) fingerprint.
  const comboCounts = {};
  for (const s of real) {
    const key = ['siteType', 'vibe', 'palette'].map((c) => s.selections[c] || '·').join('|');
    comboCounts[key] = (comboCounts[key] || 0) + 1;
  }
  let signature = null;
  const topCombo = Object.entries(comboCounts).sort((a, b) => b[1] - a[1])[0];
  if (topCombo && topCombo[1] > 0) {
    const [siteType, vibe, palette] = topCombo[0].split('|');
    signature = {
      count: topCombo[1],
      parts: [
        labelFor('siteType', siteType),
        labelFor('vibe', vibe),
        labelFor('palette', palette),
      ].filter((p) => p && p !== '·'),
    };
  }

  const avgSeconds = durations.length
    ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
    : null;
  const fastest = durations.length ? Math.min(...durations) : null;

  return {
    total: real.length,
    categories,
    models: Object.entries(models).map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
    generators: Object.entries(generators).map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
    build: { avgSeconds, fastest, sampleCount: durations.length },
    timeline: Object.entries(timeline).map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day)),
    signature,
  };
}

module.exports = { computeInsights };
