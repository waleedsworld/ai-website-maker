'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { mockSite } = require('../lib/mock-site');

const FULL = {
  siteType: 'restaurant',
  vibe: 'bold',
  palette: 'forest',
  fonts: 'classicSerif',
  layout: 'heroGrid',
  sections: ['about', 'services', 'contact'],
};

test('produces a complete, well-formed HTML document', () => {
  const html = mockSite(FULL);
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<\/html>\s*$/);
  assert.ok(html.includes('<head>') && html.includes('<body>'));
});

test('reflects the chosen palette hexes as CSS variables', () => {
  const html = mockSite(FULL);
  // forest palette bg
  assert.ok(html.includes('--bg:#1a2f23'));
  assert.ok(html.includes('--accent:#4a7c59'));
});

test('renders every chosen section with its brand copy', () => {
  const html = mockSite(FULL);
  assert.ok(html.includes('The Copper Spoon'), 'restaurant brand name present');
  assert.ok(html.includes('About'));
  assert.ok(html.includes('What We Offer')); // services title
  assert.ok(html.includes('Get In Touch')); // contact title
});

test('falls back to safe defaults for unknown / missing choices', () => {
  const html = mockSite({});
  assert.match(html, /^<!DOCTYPE html>/);
  assert.ok(html.includes('--bg:#0a2540'), 'defaults to ocean palette');
  // With no sections chosen it still emits a placeholder section.
  assert.ok(html.includes('More coming soon.'));
});

test('unknown option ids do not throw and use fallbacks', () => {
  const html = mockSite({ siteType: 'zzz', palette: 'zzz', fonts: 'zzz', layout: 'zzz', vibe: 'zzz', sections: ['zzz'] });
  assert.match(html, /^<!DOCTYPE html>/);
  assert.ok(html.includes('Loopwire'), 'unknown siteType falls back to startup brand');
});

test('nav links mirror the selected sections', () => {
  const html = mockSite({ ...FULL, sections: ['about', 'faq'] });
  assert.ok(html.includes('>About</a>'));
  assert.ok(html.includes('>FAQ</a>'));
  assert.ok(!html.includes('>Contact</a>'), 'unselected section absent from nav');
});
