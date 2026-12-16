import process from 'node:process';

const password = process.env.P11_TEST_PASSWORD;
if (typeof password !== 'string' || password.length < 12) {
  throw new Error('Set P11_TEST_PASSWORD to a temporary synthetic password of at least 12 characters.');
}

const systemVariables = new Set(['PATH', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'LOCALAPPDATA', 'USERPROFILE', 'PROGRAMDATA', 'HOME']);
for (const name of Object.keys(process.env)) {
  if (!systemVariables.has(name.toUpperCase())) delete process.env[name];
}
process.env.MONGOMS_RUNTIME_DOWNLOAD = 'false';
process.env.P05B_TEST_PASSWORD = password;
process.env.P11_BROWSER_FIXTURES = '1';

await import('./startLifeP05BBrowserHarness.js');
