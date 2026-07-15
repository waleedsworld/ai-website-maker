// The six choice categories. Every option is pickable without typing.
// `multi: true` steps toggle options with `select` and advance with `confirm`.

const CATEGORIES = [
  {
    id: 'siteType',
    title: 'What kind of site?',
    multi: false,
    options: [
      { id: 'portfolio', label: 'Portfolio', hint: 'Show off creative work' },
      { id: 'restaurant', label: 'Restaurant / Café', hint: 'Menu, hours, location' },
      { id: 'startup', label: 'Tech Startup', hint: 'Product landing page' },
      { id: 'photography', label: 'Photography Studio', hint: 'Visual-first showcase' },
      { id: 'blog', label: 'Personal Blog', hint: 'Writing and thoughts' },
    ],
  },
  {
    id: 'vibe',
    title: 'Pick a vibe',
    multi: false,
    options: [
      { id: 'minimal', label: 'Minimal', hint: 'Clean, lots of whitespace' },
      { id: 'playful', label: 'Playful', hint: 'Fun shapes, bouncy energy' },
      { id: 'elegant', label: 'Elegant', hint: 'Refined, luxurious feel' },
      { id: 'bold', label: 'Bold / Brutalist', hint: 'Heavy type, raw edges' },
      { id: 'retro', label: 'Retro', hint: '70s–90s nostalgia' },
    ],
  },
  {
    id: 'palette',
    title: 'Color palette',
    multi: false,
    options: [
      { id: 'ocean', label: 'Ocean', hint: 'Deep blues & teal', swatch: ['#0a2540', '#1b6ca8', '#7fd1e0'] },
      { id: 'sunset', label: 'Sunset', hint: 'Warm orange & pink', swatch: ['#2d1b3d', '#e85d47', '#ffb677'] },
      { id: 'forest', label: 'Forest', hint: 'Greens & earth tones', swatch: ['#1a2f23', '#4a7c59', '#d9c5a0'] },
      { id: 'mono', label: 'Monochrome', hint: 'Black, white, gray', swatch: ['#111111', '#555555', '#f2f2f2'] },
      { id: 'candy', label: 'Candy', hint: 'Soft pastels', swatch: ['#7c5cbf', '#f78fb3', '#a8e6cf'] },
    ],
  },
  {
    id: 'fonts',
    title: 'Typography',
    multi: false,
    options: [
      { id: 'modernSans', label: 'Modern Sans', hint: 'Inter / Helvetica feel' },
      { id: 'classicSerif', label: 'Classic Serif', hint: 'Bookish, editorial' },
      { id: 'mono', label: 'Techy Mono', hint: 'Monospace, terminal vibes' },
      { id: 'rounded', label: 'Rounded Friendly', hint: 'Soft, approachable' },
      { id: 'displayMix', label: 'Display + Serif', hint: 'Big headlines, serif body' },
    ],
  },
  {
    id: 'layout',
    title: 'Page layout',
    multi: false,
    options: [
      { id: 'singleColumn', label: 'Single Column', hint: 'One flow, top to bottom' },
      { id: 'heroGrid', label: 'Hero + Grid', hint: 'Big intro, card grid below' },
      { id: 'split', label: 'Split Screen', hint: 'Two halves side by side' },
      { id: 'magazine', label: 'Magazine', hint: 'Mixed columns, editorial' },
      { id: 'centeredCard', label: 'Centered Card', hint: 'Floating card, focused' },
    ],
  },
  {
    id: 'sections',
    title: 'Which sections? (pick any)',
    multi: true,
    options: [
      { id: 'about', label: 'About' },
      { id: 'gallery', label: 'Gallery / Work' },
      { id: 'services', label: 'Services / Menu' },
      { id: 'testimonials', label: 'Testimonials' },
      { id: 'contact', label: 'Contact' },
      { id: 'faq', label: 'FAQ' },
    ],
  },
];

module.exports = { CATEGORIES };
