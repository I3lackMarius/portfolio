import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAccountDefinition } from './accounts.js';

const account = {
  id: 'account-synthetic-001',
  tenantId: 'tenant-synthetic-001',
  name: '  Daily account  ',
  type: 'checking',
  currency: 'EUR',
  status: 'active',
  origin: 'manual',
};

test('manual, cash, and provider-linked account definitions are normalized', () => {
  assert.equal(validateAccountDefinition(account).name, 'Daily account');
  assert.equal(
    validateAccountDefinition({ ...account, type: 'cash' }).type,
    'cash',
  );

  const linked = validateAccountDefinition({
    ...account,
    provider: 'sample-bank',
    providerLinkId: 'link-synthetic-001',
    providerAccountId: 'account-provider-synthetic-001',
    maskedReference: '•••• 1234',
  });
  assert.equal(linked.providerLinkId, 'link-synthetic-001');
  assert.equal(linked.maskedReference, '•••• 1234');
});

test('account identity, tenant, name, type, currency, and status are required', () => {
  for (const invalid of [
    { ...account, id: '' },
    { ...account, tenantId: undefined },
    { ...account, name: '   ' },
    { ...account, type: 'investment' },
    { ...account, currency: 'XYZ' },
    { ...account, status: 'deleted' },
  ]) {
    assert.throws(() => validateAccountDefinition(invalid));
  }
});

test('imported and synchronized accounts require a provider key', () => {
  assert.throws(() =>
    validateAccountDefinition({ ...account, origin: 'import' }),
  );
  assert.throws(() =>
    validateAccountDefinition({
      ...account,
      origin: 'bank_sync',
      provider: 'Enable Banking',
    }),
  );
  assert.equal(
    validateAccountDefinition({
      ...account,
      origin: 'bank_sync',
      provider: 'enable-banking',
    }).provider,
    'enable-banking',
  );
});

test('provider references require a provider and displayed account references stay masked', () => {
  assert.throws(() =>
    validateAccountDefinition({
      ...account,
      providerLinkId: 'link-synthetic-001',
    }),
  );
  assert.throws(() =>
    validateAccountDefinition({
      ...account,
      maskedReference: 'DE89370400440532013000',
    }),
  );
});
