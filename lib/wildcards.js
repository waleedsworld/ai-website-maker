// A deck of concrete design moves. Every build secretly draws a few and the
// design model MUST honor them — controlled randomness so no two sites with
// the same choices come out the same, without wandering into ugly.

const WILDCARDS = [
  'a diagonal or skewed hero composition instead of horizontal bands',
  'one oversized editorial numeral or letter used as a graphic element',
  'a marquee-style scrolling text strip between two sections',
  'duotone treatment on all imagery',
  'a sticky sidebar or rail with section markers',
  'mixed typography: one word of the headline in a contrasting italic serif',
  'an exaggerated 2-6rem border-radius language on every surface',
  'brutalist 3px solid borders and hard offset shadows instead of soft shadows',
  'a full-bleed color-blocked section that inverts the page palette',
  'overlapping cards that break their container edges',
  'a vertical text label running up the side of the page',
  'giant quotation marks or asterisk glyphs as decorative anchors',
  'a bento-grid section with deliberately irregular cell sizes',
  'numbered sections with huge outlined index numbers (01, 02, 03)',
  'a ticker/badge cluster of pill-shaped tags in the hero',
  'one section laid out as a horizontal scroll-snap strip',
  'hover states that shift an entire card\'s background hue',
  'a footer that is unusually tall and treated as its own designed scene',
  'thin hairline rules used obsessively to grid the whole page',
  'a split headline where words stagger across two or three lines with indents',
  'floating micro-labels (uppercase, letter-spaced) annotating sections like a blueprint',
  'a noise/grain texture overlay on hero and footer',
  'gradient text on exactly one key word',
  'circular or arch-shaped image masks instead of rectangles',
  'a timeline or step-flow presented as a curved connected path',
  'CSS-only marquee of client names or keywords in outlined text',
  'alternating section backgrounds that zigzag between two tints',
  'a "polaroid stack" arrangement for gallery items with slight rotations',
  'dark hero over a light page (or the inverse) with a hard cut, no gradient blend',
  'an oversized CTA button that spans the full content width',
  'link underlines replaced by highlighter-style background strokes',
  'a stats row where numbers animate in with a counter feel (CSS only)',
  'section headings pushed hard to one edge with body content offset the other way',
  'a repeating geometric motif (dots, crosses, waves) echoed in at least three places',
  'image captions styled like museum placards',
  'first letter of the opening paragraph as a large drop cap',
];

function drawWildcards(count = 2) {
  const deck = [...WILDCARDS];
  const drawn = [];
  while (drawn.length < count && deck.length) {
    drawn.push(deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
  }
  return drawn;
}

module.exports = { WILDCARDS, drawWildcards };
