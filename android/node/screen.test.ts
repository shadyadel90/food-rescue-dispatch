import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../app/src/main/kotlin/${path}`, import.meta.url), 'utf8');
test('no picture of the app is kept for the list of recent apps, and a new password cannot be captured or selected', () => {
  const main = read('MainActivity.kt');
  assert.match(main, /SDK_INT >= Build\.VERSION_CODES\.TIRAMISU\) setRecentsScreenshotEnabled\(false\)/); assert.match(main, /if \(st\.secret != null\) WindowManager\.LayoutParams\.FLAG_SECURE else 0/);
  assert.doesNotMatch(read('ui/App.kt'), /SelectionContainer/);
});
test('a tap through the window of another app does nothing', () => assert.match(read('MainActivity.kt'), /decorView\.filterTouchesWhenObscured = true/));
