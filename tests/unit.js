/**
 * Unit tests — the applicable tier for this project (no server, so the smoke and
 * integration tiers do not apply). Covers the two pieces of logic that carry
 * real risk: the SSRF guard on the fetch proxies, and the deterministic scoring
 * in analyser.ts.
 *
 * Run: npm run test:unit
 *
 * Node 24 strips TypeScript natively, so the .ts sources are imported directly
 * with no build step or test framework.
 */
import { test, assert, assertEqual, summarise } from './util.js';
import {
  validateTarget,
  isBlockedHost,
  isHtmlContentType,
} from '../src/services/urlGuard.ts';
import {
  analyseAll,
  analyseFirstImpressions,
  analyseImages,
} from '../src/services/analyser.ts';

console.log('unit: content-checker');

/* ---------------------------------------------------------------- *
 * urlGuard.ts — SSRF protection on the public fetch proxy
 * ---------------------------------------------------------------- */

await test('guard: accepts an ordinary public https URL', () => {
  const result = validateTarget('https://example.com/page');
  assert(result.ok, 'should accept');
  assertEqual(result.url.hostname, 'example.com', 'hostname');
});

await test('guard: rejects a missing url parameter', () => {
  const result = validateTarget(null);
  assert(!result.ok, 'should reject');
  assertEqual(result.status, 400, 'status');
  assertEqual(result.message, 'Missing "url" parameter', 'message');
});

await test('guard: rejects unparseable input', () => {
  const result = validateTarget('not a url');
  assert(!result.ok, 'should reject');
  assertEqual(result.message, 'Invalid URL', 'message');
});

await test('guard: rejects non-HTTP schemes', () => {
  for (const url of [
    'file:///etc/passwd',
    'ftp://example.com/x',
    'data:text/html,<h1>hi</h1>',
  ]) {
    const result = validateTarget(url);
    assert(!result.ok, `${url} should be rejected`);
    assertEqual(result.message, 'Only HTTP/HTTPS URLs are allowed', 'message');
  }
});

await test('guard: blocks RFC1918 private ranges', () => {
  for (const host of [
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
  ]) {
    assert(isBlockedHost(host), `${host} must be blocked`);
    assert(!validateTarget(`http://${host}/`).ok, `${host} via validateTarget`);
  }
});

await test('guard: blocks loopback and "this network"', () => {
  for (const host of ['127.0.0.1', '127.1.1.1', '0.0.0.0', 'localhost']) {
    assert(isBlockedHost(host), `${host} must be blocked`);
  }
});

await test('guard: blocks cloud metadata at 169.254.169.254', () => {
  // The single highest-value SSRF target: on most cloud runtimes this endpoint
  // returns instance credentials to anything that can reach it.
  assert(isBlockedHost('169.254.169.254'), 'metadata endpoint must be blocked');
  const result = validateTarget('http://169.254.169.254/latest/meta-data/');
  assert(!result.ok, 'should reject');
  assertEqual(result.message, 'Private/local URLs are not allowed', 'message');
});

await test('guard: blocks IPv6 loopback, unique-local and link-local', () => {
  for (const host of [
    '[::1]',
    '::1',
    '[fc00::1]',
    '[fd12:3456::1]',
    '[fe80::1]',
  ]) {
    assert(isBlockedHost(host), `${host} must be blocked`);
  }
});

await test('guard: blocks internal-only TLDs', () => {
  for (const host of ['db.internal', 'printer.local', 'app.localhost']) {
    assert(isBlockedHost(host), `${host} must be blocked`);
  }
});

await test('guard: a trailing DNS root dot does not bypass the blocklist', () => {
  // "localhost." is the fully-qualified form of "localhost" and resolves to the
  // same address, so without normalisation every name-based rule below is
  // evaded by appending one character.
  for (const host of [
    'localhost.',
    'db.internal.',
    'printer.local.',
    'app.localhost.',
  ]) {
    assert(isBlockedHost(host), `${host} must be blocked`);
    assert(!validateTarget(`http://${host}/`).ok, `${host} via validateTarget`);
  }
});

await test('guard: hostname matching is case-insensitive', () => {
  for (const host of [
    'LOCALHOST',
    'LocalHost.',
    'DB.INTERNAL',
    'Printer.Local',
  ]) {
    assert(isBlockedHost(host), `${host} must be blocked`);
  }
});

await test('guard: does not over-block public hosts that merely contain keywords', () => {
  // "localhost" as a substring of a real registrable domain is a public host.
  for (const host of [
    'example.com',
    'mylocalhostings.com',
    'internal-affairs.com',
    'local-news.com.au',
  ]) {
    assert(!isBlockedHost(host), `${host} must NOT be blocked`);
  }
});

await test('guard: content-type must be HTML', () => {
  assert(isHtmlContentType('text/html; charset=utf-8'), 'text/html');
  assert(isHtmlContentType('application/xhtml+xml'), 'xhtml');
  assert(!isHtmlContentType('application/pdf'), 'pdf rejected');
  assert(!isHtmlContentType('image/png'), 'png rejected');
  assert(!isHtmlContentType(null), 'absent header rejected');
});

/* ---------------------------------------------------------------- *
 * analyser.ts — deterministic scoring
 * ---------------------------------------------------------------- */

/** A page with nothing on it: the floor case. */
function emptyPage(overrides = {}) {
  return {
    title: null,
    metaDescription: null,
    canonical: null,
    metaRobots: null,
    ogTitle: null,
    ogDescription: null,
    ogImage: null,
    headings: [],
    images: [],
    internalLinks: [],
    externalLinks: [],
    schemaMarkup: [],
    bodyText: '',
    paragraphs: [],
    url: 'https://example.com/',
    ...overrides,
  };
}

await test('analyser: returns the five documented sections', () => {
  const sections = analyseAll(emptyPage());
  assertEqual(sections.length, 5, 'section count');
  assertEqual(
    sections.map((s) => s.name).join(' | '),
    'First Impressions | Content Structure | Images | Links | AI & Search Readiness',
    'section names and order',
  );
});

await test('analyser: section maxScores match the documented 25/25/15/10/25', () => {
  // CLAUDE.md publishes these totals and they must stay in sync with
  // precompute.js in the AEO-Audit-Tool (Content Checker Pro).
  const sections = analyseAll(emptyPage());
  assertEqual(
    sections.map((s) => s.maxScore).join(','),
    '25,25,15,10,25',
    'per-section maxScore',
  );
});

await test('analyser: total maxScore is exactly 100', () => {
  const total = analyseAll(emptyPage()).reduce((sum, s) => sum + s.maxScore, 0);
  assertEqual(total, 100, 'total maxScore');
});

await test('analyser: every section maxScore equals the sum of its checks', () => {
  // Holds for all five sections and for pages with and without images. A header
  // reading n/15 above checks totalling 5 is the bug this pins down: the user
  // sees points disappear with no row accounting for them.
  for (const page of [
    emptyPage(),
    emptyPage({ images: [{ src: '/a.png', alt: 'x' }] }),
  ]) {
    for (const section of analyseAll(page)) {
      const sum = section.checks.reduce((n, c) => n + c.maxPoints, 0);
      assertEqual(sum, section.maxScore, `${section.name} check maxPoints sum`);
    }
  }
});

await test('analyser: no-images page still scores 5/15, matching Content Checker Pro', () => {
  // The score must stay 5-of-15: it mirrors AEO-Audit-Tool
  // server/src/precompute.js:311, and both tools must score a page identically.
  const section = analyseImages(emptyPage({ images: [] }));
  assertEqual(section.score, 5, 'score');
  assertEqual(section.maxScore, 15, 'maxScore');
  // ...and the breakdown must account for all 15, including the unavailable 10.
  const shown = section.checks.reduce((n, c) => n + c.maxPoints, 0);
  assertEqual(shown, 15, 'points covered by visible checks');
  const alt = section.checks.find((c) => c.label === 'Alt text coverage');
  assert(alt, 'the unavailable alt-text points are shown as their own check');
  assertEqual(alt.points, 0, 'no points awarded for them');
  assertEqual(alt.maxPoints, 10, 'and they account for the full remainder');
});

await test('analyser: sections with images have checks summing to the full 15', () => {
  const section = analyseImages(
    emptyPage({ images: [{ src: '/a.png', alt: 'A described image' }] }),
  );
  const sum = section.checks.reduce((n, c) => n + c.maxPoints, 0);
  assertEqual(sum, section.maxScore, 'check maxPoints sum');
  assertEqual(section.maxScore, 15, 'maxScore');
});

await test('analyser: each section score equals the sum of its check points', () => {
  const page = emptyPage({
    title: 'A reasonably descriptive page title for testing purposes!!',
    metaDescription: 'x'.repeat(140),
    headings: [
      { level: 1, text: 'Main heading' },
      { level: 2, text: 'A subheading' },
    ],
    images: [{ src: '/a.png', alt: 'A described image' }],
    internalLinks: [{ href: '/about', text: 'About the team' }],
    externalLinks: [{ href: 'https://example.org', text: 'Reference source' }],
    paragraphs: ['Some body copy here.', 'And a second paragraph.'],
    bodyText: 'Some body copy here. And a second paragraph.',
  });
  for (const section of analyseAll(page)) {
    const sum = section.checks.reduce((n, c) => n + c.points, 0);
    assertEqual(sum, section.score, `${section.name} check points sum`);
  }
});

await test('analyser: scores stay within 0..maxScore for both extremes', () => {
  const rich = emptyPage({
    title: 'An example page title that sits in the ideal length window ok',
    metaDescription: 'y'.repeat(140),
    canonical: 'https://example.com/',
    metaRobots: 'index, follow',
    ogTitle: 'Example',
    ogDescription: 'Example description',
    ogImage: 'https://example.com/og.png',
    headings: [
      { level: 1, text: 'Main heading' },
      { level: 2, text: 'What is this?' },
      { level: 3, text: 'Detail' },
    ],
    images: [
      { src: '/a.png', alt: 'A described image' },
      { src: '/b.png', alt: 'Another described image' },
    ],
    internalLinks: [{ href: '/about', text: 'About the team' }],
    externalLinks: [{ href: 'https://example.org', text: 'Reference source' }],
    schemaMarkup: [{ type: 'FAQPage', raw: '{}' }],
    paragraphs: Array.from(
      { length: 10 },
      (_, i) => `Paragraph ${i} of body copy.`,
    ),
    bodyText: Array.from(
      { length: 10 },
      (_, i) => `Paragraph ${i} of body copy.`,
    ).join(' '),
  });

  for (const page of [emptyPage(), rich]) {
    for (const section of analyseAll(page)) {
      assert(section.score >= 0, `${section.name} score not negative`);
      assert(
        section.score <= section.maxScore,
        `${section.name} score ${section.score} exceeds max ${section.maxScore}`,
      );
      for (const c of section.checks) {
        assert(c.points >= 0, `${c.label} points not negative`);
        assert(c.points <= c.maxPoints, `${c.label} points exceed maxPoints`);
      }
    }
  }
});

await test('analyser: a richer page outscores an empty one', () => {
  const score = (p) => analyseAll(p).reduce((n, s) => n + s.score, 0);
  const rich = emptyPage({
    title: 'An example page title that sits in the ideal length window ok',
    metaDescription: 'y'.repeat(140),
    canonical: 'https://example.com/',
    headings: [{ level: 1, text: 'Main heading' }],
    images: [{ src: '/a.png', alt: 'A described image' }],
    internalLinks: [{ href: '/about', text: 'About the team' }],
    paragraphs: ['Body copy.'],
    bodyText: 'Body copy.',
  });
  assert(score(rich) > score(emptyPage()), 'rich page should score higher');
});

await test('analyser: title in the 50-60 char window scores full marks', () => {
  const title = 'A'.repeat(55);
  const section = analyseFirstImpressions(emptyPage({ title }));
  const titleCheck = section.checks.find((c) => c.label === 'Page title');
  assert(titleCheck, 'Page title check present');
  assertEqual(titleCheck.status, 'good', 'status');
  assertEqual(titleCheck.points, titleCheck.maxPoints, 'full points');
});

await test('analyser: a missing title scores zero and is flagged missing', () => {
  const section = analyseFirstImpressions(emptyPage());
  const titleCheck = section.checks.find((c) => c.label === 'Page title');
  assertEqual(titleCheck.status, 'missing', 'status');
  assertEqual(titleCheck.points, 0, 'zero points');
});

await test('analyser: an over-long title is penalised but not zeroed', () => {
  const section = analyseFirstImpressions(
    emptyPage({ title: 'A'.repeat(120) }),
  );
  const titleCheck = section.checks.find((c) => c.label === 'Page title');
  assertEqual(titleCheck.status, 'needs-work', 'status');
  assert(titleCheck.points > 0, 'partial credit');
  assert(titleCheck.points < titleCheck.maxPoints, 'not full marks');
});

await test('analyser: images with no alt text score below fully-described images', () => {
  const described = analyseImages(
    emptyPage({ images: [{ src: '/a.png', alt: 'A described image' }] }),
  );
  const bare = analyseImages(
    emptyPage({ images: [{ src: '/a.png', alt: null }] }),
  );
  assert(bare.score < described.score, 'missing alt text should score lower');
});

await test('analyser: every check carries the fields the UI renders', () => {
  for (const section of analyseAll(emptyPage())) {
    assert(
      typeof section.icon === 'string' && section.icon,
      `${section.name} icon`,
    );
    for (const c of section.checks) {
      assert(typeof c.label === 'string' && c.label, 'label');
      assert(typeof c.detail === 'string' && c.detail, `${c.label} detail`);
      assert(typeof c.fix === 'string', `${c.label} fix`);
      assert(
        ['good', 'needs-work', 'missing', 'error'].includes(c.status),
        `${c.label} status is a known value, got ${c.status}`,
      );
    }
  }
});

summarise('unit');
