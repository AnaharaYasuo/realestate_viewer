import assert from 'node:assert/strict';
import test from 'node:test';

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

test('linear email regex accepts valid emails and rejects malformed input', () => {
  assert.equal(EMAIL_RE.test('owner@example.com'), true);
  assert.equal(EMAIL_RE.test('user.name+tag@sub.example.co.jp'), true);
  assert.equal(EMAIL_RE.test('not-an-email'), false);
  assert.equal(EMAIL_RE.test('a@b'), false);
});

test('safe URL normalization blocks non-http protocols', () => {
  const toSafeHref = (raw) => {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
    } catch {
      return null;
    }
  };
  assert.equal(toSafeHref('https://example.com/p/1'), 'https://example.com/p/1');
  assert.equal(toSafeHref('javascript:alert(1)'), null);
  assert.equal(toSafeHref('data:text/html,hi'), null);
});