import process from 'node:process';

if (typeof process.env.P10_TEST_PASSWORD !== 'string' || process.env.P10_TEST_PASSWORD.length < 12) {
  throw new Error('Set P10_TEST_PASSWORD to a temporary synthetic password of at least 12 characters.');
}

process.env.P05B_TEST_PASSWORD = process.env.P10_TEST_PASSWORD;
delete process.env.P10_TEST_PASSWORD;
process.env.P10_BROWSER_FIXTURES = '1';

await import('./startLifeP05BBrowserHarness.js');
