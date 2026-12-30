import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('only a Debug build may talk to this machine without https', () => {
  const app = readFileSync(new URL('./Stillwarm/StillwarmApp.swift', import.meta.url), 'utf8'), release = app.replace(/#if DEBUG\n[\s\S]*?(?:#else\n([\s\S]*?))?#endif\n/g, '$1');
  assert.match(app, /#if DEBUG[\s\S]*localhost/); assert.doesNotMatch(release, /localhost|127\.0\.0\.1/); assert.match(release, /server\.scheme == "https"/);
});
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
test('a new password cannot be selected, and every screen that can show one is covered while the app is away', () => {
  const people = read('./FoodRescueKit/Sources/FoodRescueUI/PeopleView.swift'), root = read('./FoodRescueKit/Sources/FoodRescueUI/RootView.swift');
  assert.doesNotMatch(people, /textSelection/); assert.match(root, /if scenePhase != \.active/); assert.match(root, /\.coveredWhileAway\(\)/);
  assert.equal(people.match(/\.coveredWhileAway\(\)/g)?.length, people.match(/^ +SecretView\(/gm)?.length);
});
test('a new install does not open with the sign-in of the one before', () => {
  assert.match(read('./Stillwarm/StillwarmApp.swift'), /KeychainSession\(isNewInstall: !UserDefaults\.standard\.bool\(forKey: "installed"\)\)/);
});
test('the privacy manifest declares UserDefaults, what is collected, and no tracking', () => {
  const m = read('./Stillwarm/PrivacyInfo.xcprivacy');
  for (const x of ['NSPrivacyAccessedAPICategoryUserDefaults', 'CA92.1', 'NSPrivacyCollectedDataTypeName', 'NSPrivacyCollectedDataTypeUserID', 'NSPrivacyCollectedDataTypeOtherUserContent']) assert.ok(m.includes(`<string>${x}</string>`), x);
  assert.match(m, /<key>NSPrivacyTracking<\/key>\s*<false\/>/);
});
