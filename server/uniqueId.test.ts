import test from 'node:test';
import assert from 'node:assert/strict';
import { generateUniqueId, UNIQUE_ID_REGEX } from './db';

test('Unique ID generator produces strictly 4-char [a-zA-Z1-9] IDs with no zeros', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const id = generateUniqueId();
    assert.equal(id.length, 4, `Expected length 4, got ${id}`);
    assert.ok(UNIQUE_ID_REGEX.test(id), `Invalid Unique ID: ${id}`);
    assert.ok(!id.includes('0'), `Unique ID must never contain zero: ${id}`);
    seen.add(id);
  }
  // Over 500 random draws from 61^4 (~13.8M), collision rate is tiny
  assert.ok(seen.size >= 498, `Expected near-unique sample, got ${seen.size}/500`);
});

test('Unique ID regex is case-sensitive and rejects invalid inputs', () => {
  assert.ok(UNIQUE_ID_REGEX.test('aB3k'));
  assert.ok(UNIQUE_ID_REGEX.test('ZZ9y'));
  assert.ok(!UNIQUE_ID_REGEX.test('aB0k'), 'Must reject digit 0');
  assert.ok(!UNIQUE_ID_REGEX.test('abc'), 'Must reject length < 4');
  assert.ok(!UNIQUE_ID_REGEX.test('abcde'), 'Must reject length > 4');
  assert.ok(!UNIQUE_ID_REGEX.test('ab-1'), 'Must reject punctuation');
  assert.ok(!UNIQUE_ID_REGEX.test('ab 1'), 'Must reject whitespace');
});
