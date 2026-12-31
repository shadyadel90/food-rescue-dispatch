import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
test('every action and scanner in a workflow is one exact version', () => {
  for (const f of readdirSync(new URL('../.github/workflows/', import.meta.url))) for (const line of read(`.github/workflows/${f}`).split('\n')) {
    const use = /uses: (.+)$/.exec(line)?.[1]; if (use) assert.match(use, /^[\w/-]+@[0-9a-f]{40} # v\d+$/, f);
    if (/docker run/.test(line)) assert.match(line, /@sha256:[0-9a-f]{64} /, f);
  }
});
test('the job that publishes the demo runs no package code', () => {
  const publishing = read('.github/workflows/pages.yml').split(/^  (?=\w+:)/m).filter((job) => /: write$/m.test(job));
  assert.equal(publishing.length, 1); assert.doesNotMatch(publishing[0]!, /run:|checkout|setup-node/);
});
test('the image is built on one exact Node image', () => { for (const [, image] of read('Dockerfile').matchAll(/^FROM (\S+)/gm)) assert.match(image!, /^node:22-alpine@sha256:[0-9a-f]{64}$/); });
test('the iPhone app takes the SQLCipher version that was tested', () => {
  const pin = (JSON.parse(read('ios/FoodRescueKit/Package.resolved')) as { pins: { identity: string; state: { version: string } }[] }).pins.find((p) => p.identity === 'sqlcipher.swift')!;
  assert.ok(read('ios/FoodRescueKit/Package.swift').includes(`SQLCipher.swift.git", exact: "${pin.state.version}"`));
});
