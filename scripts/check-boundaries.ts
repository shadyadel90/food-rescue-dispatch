import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** packages/domain may import only its own files. No AI, no network, no database, no Node modules. */
export function importsIn(source: string): string[] {
  const found = [...source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);
  if (/\brequire\s*\(/.test(source)) found.push('require()');
  if (/\bfetch\s*\(/.test(source)) found.push('fetch()');
  return found;
}
export const isAllowedInDomain = (spec: string): boolean => /^\.\.?\/[\w./-]+\.ts$/.test(spec) && !spec.includes('../../');
export function violations(dir: string): string[] {
  return readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.ts') && statSync(join(dir, f)).isFile())
    .flatMap((f) => importsIn(readFileSync(join(dir, f), 'utf8')).filter((s) => !isAllowedInDomain(s)).map((s) => `${f}: ${s}`));
}
if (import.meta.main) {
  const bad = violations('packages/domain/src');
  if (bad.length > 0) { console.error(`packages/domain must stay pure:\n  ${bad.join('\n  ')}`); process.exit(1); }
  console.log('packages/domain imports nothing outside itself');
}
