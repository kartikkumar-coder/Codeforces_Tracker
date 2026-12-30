import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PUBLIC_SITE_ORIGIN, escapeHtml, publicSiteOrigin, publicSiteHeaders } from './public-topics-config.mjs';

test('accepts only clean HTTPS origins for canonical URLs', () => {
  assert.equal(publicSiteOrigin(), DEFAULT_PUBLIC_SITE_ORIGIN);
  assert.equal(publicSiteOrigin('https://example.com/'), 'https://example.com');
  for (const value of ['http://example.com', 'https://user:secret@example.com', 'https://example.com/path',
    'https://example.com/?query=1', 'https://example.com/#fragment', 'https://example.com/path/..',
    'https://example.com?', 'https://example.com\\other', ' https://example.com', 'not a URL']) {
    assert.throws(() => publicSiteOrigin(value), /HTTPS origin/);
  }
});

test('escapes text and attributes in generated HTML and XML', () => {
  assert.equal(escapeHtml(`<a title="x&y">'`), '&lt;a title=&quot;x&amp;y&quot;&gt;&#39;');
});

test('generates a home canonical and noindex only for workspace paths', () => {
  const headers = publicSiteHeaders('https://example.com/', ['/practice', '/solve', '/practice']);
  assert.match(headers, /\n\/\n  Link: <https:\/\/example\.com\/>; rel="canonical"\n/);
  for (const path of ['/practice', '/practice/', '/solve', '/solve/', '/solve/*', '/reset-password']) {
    assert.ok(headers.includes(`\n${path}\n  X-Robots-Tag: noindex\n`), path);
  }
  assert.equal(headers.match(/\n\/practice\n/g)?.length, 1);
  assert.doesNotMatch(headers, /\n\/(topics|pricing|privacy|support)\n/);
  for (const path of ['/', '/topics/lesson', '/foo?query', '/*', '/bad\nheader']) {
    assert.throws(() => publicSiteHeaders('https://example.com', [path]), /Workspace paths/);
  }
  assert.throws(() => publicSiteHeaders('http://example.com', []), /HTTPS origin/);
});
