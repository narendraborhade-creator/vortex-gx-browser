import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeVaultHealth,
  decryptVaultEntries,
  doesEntryMatchUrl,
  encryptVaultEntries,
  evaluatePasswordStrength,
  generateStrongPassword,
  normalizeCredentialDomain,
  type PasswordEntry,
} from './passwordVault';

test('encryptVaultEntries and decryptVaultEntries protect credentials with AES-GCM and reject wrong passphrases', async () => {
  const sampleEntries: PasswordEntry[] = [
    {
      id: 'pw-1',
      siteName: 'GitHub',
      domain: 'github.com',
      url: 'https://github.com',
      username: 'dev@example.com',
      password: 'UltraSecret!Password#2026',
      notes: 'Work account',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
  ];

  const encrypted = await encryptVaultEntries(sampleEntries, 'MyMasterPassphrase!99');
  const serialized = JSON.stringify(encrypted);

  // Plaintext password & username must NEVER appear in the encrypted vault blob
  assert.equal(serialized.includes('UltraSecret!Password#2026'), false);
  assert.equal(serialized.includes('dev@example.com'), false);
  assert.equal(encrypted.version, 1);

  const decrypted = await decryptVaultEntries(encrypted, 'MyMasterPassphrase!99');
  assert.deepEqual(decrypted, sampleEntries);

  await assert.rejects(
    () => decryptVaultEntries(encrypted, 'WrongPassphrase'),
    /Incorrect master password/
  );
});

test('generateStrongPassword respects options and scores strong', () => {
  const pw = generateStrongPassword({
    length: 20,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
  });
  assert.equal(pw.length, 20);
  assert.match(pw, /[A-Z]/);
  assert.match(pw, /[a-z]/);
  assert.match(pw, /[0-9]/);
  assert.match(pw, /[!@#$%^&*\-_=+?]/);
  assert.equal(evaluatePasswordStrength(pw).level, 'strong');
  assert.equal(evaluatePasswordStrength('1234').level, 'weak');
});

test('normalizeCredentialDomain, doesEntryMatchUrl, and analyzeVaultHealth work accurately', () => {
  assert.deepEqual(normalizeCredentialDomain('https://www.GitHub.com/login'), {
    domain: 'github.com',
    url: 'https://www.github.com',
  });
  assert.equal(doesEntryMatchUrl({ domain: 'github.com' }, 'https://gist.github.com/user'), true);
  assert.equal(doesEntryMatchUrl({ domain: 'github.com' }, 'https://evilgithub.com/login'), false);

  const health = analyzeVaultHealth([
    {
      id: '1',
      siteName: 'A',
      domain: 'a.com',
      url: 'https://a.com',
      username: 'u1',
      password: 'weak',
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: '2',
      siteName: 'B',
      domain: 'b.com',
      url: 'https://b.com',
      username: 'u2',
      password: 'weak',
      createdAt: 1,
      updatedAt: 1,
    },
  ]);
  assert.deepEqual(health, { total: 2, weakCount: 2, reusedCount: 2 });
});
