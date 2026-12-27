import { test } from 'node:test';
import assert from 'node:assert/strict';
import User from './User.js';

test('password hook hashes once and preserves existing password hashes', async () => {
  const user = new User({
    name: 'Test',
    email: 'test@example.invalid',
    password: 'LocalTestPassword42!',
  });
  await user.schema.s.hooks.execPre('save', user);
  assert.notEqual(user.password, 'LocalTestPassword42!');
  assert.equal(await user.matchPassword('LocalTestPassword42!'), true);
  assert.equal(await user.matchPassword('wrong-password'), false);
  user.unmarkModified('password');
  const hash = user.password;
  await user.schema.s.hooks.execPre('save', user);
  assert.equal(user.password, hash);
});
