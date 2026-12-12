import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

function readActiveRules(): string {
  if (fs.existsSync(rulesPath)) return fs.readFileSync(rulesPath, 'utf-8');
  return fs.readFileSync(draftPath, 'utf-8');
}

test('Firestore rules enforce default-deny safety net and rules_version 2', () => {
  const rules = readActiveRules();
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('Firestore rules cover every collection defined in firebase-blueprint.json', () => {
  const rules = readActiveRules();
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8')) as {
    firestore: Record<string, unknown>;
  };
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.includes('/users/{userId}'));
  assert.ok(paths.includes('/users/{userId}/bookmarks/{bookmarkId}'));
  assert.ok(paths.includes('/users/{userId}/shortcuts/{shortcutId}'));
  assert.ok(paths.includes('/users/{userId}/history/{historyId}'));

  assert.match(rules, /match\s+\/users\/\{userId\}/);
  assert.match(rules, /match\s+\/bookmarks\/\{bookmarkId\}/);
  assert.match(rules, /match\s+\/shortcuts\/\{shortcutId\}/);
  assert.match(rules, /match\s+\/history\/\{historyId\}/);
});

test('Firestore rules enforce Dirty Dozen security invariants', () => {
  const rules = readActiveRules();
  // Email verification required
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  // Strict key validation (no shadow fields)
  assert.match(rules, /hasAll\(/);
  assert.match(rules, /hasOnly\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  // Path ID hardening
  assert.match(rules, /isValidId\(/);
  // Temporal integrity (server time)
  assert.match(rules, /request\.time/);
  // Safe http/https URL guard
  assert.match(rules, /\^https\?:\/\/\.\+/);
  // Master Gate parent check
  assert.match(rules, /parentUserExists\(userId\)/);
  // Secure list checks resource.data / existing()
  assert.match(rules, /allow list: if isVerifiedUser\(\) && isOwner\(userId\) && existing\(\)\.ownerId == request\.auth\.uid;/);
});
