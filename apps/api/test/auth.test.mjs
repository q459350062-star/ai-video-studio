import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issueSession, verifySession } from '../src/auth.mjs';

test('session tokens are signed, expiring, and reject tampering', () => {
  process.env.STUDIO_ACCESS_PASSWORD = 'correct horse';
  const token = issueSession('correct horse', 'x'.repeat(40), 1_800_000_000_000);
  assert.ok(token);
  assert.equal(verifySession(token, 'x'.repeat(40), 1_800_000_000_000), true);
  assert.equal(verifySession(token, 'y'.repeat(40), 1_800_000_000_000), false);
  assert.equal(verifySession(token + 'x', 'x'.repeat(40), 1_800_000_000_000), false);
  assert.equal(verifySession(token, 'x'.repeat(40), 1_800_000_000_000 + 9 * 60 * 60 * 1000), false);
});
