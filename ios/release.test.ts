import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('only a Debug build may talk to this machine without https', () => {
  const app = readFileSync(new URL('./Stillwarm/StillwarmApp.swift', import.meta.url), 'utf8'), release = app.replace(/#if DEBUG\n[\s\S]*?(?:#else\n([\s\S]*?))?#endif\n/g, '$1');
  assert.match(app, /#if DEBUG[\s\S]*localhost/); assert.doesNotMatch(release, /localhost|127\.0\.0\.1/); assert.match(release, /server\.scheme == "https"/);
});
