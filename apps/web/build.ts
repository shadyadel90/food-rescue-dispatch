import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { FONTS } from '@frd/ui/fonts';

/** Three files that the API serves from its own address: the page, its code and its styles. */
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export async function files(): Promise<Map<string, { type: string; body: Buffer }>> {
  const { outputFiles } = await build({ entryPoints: [at('src/main.ts')], bundle: true, format: 'esm', target: 'es2023', minify: true, write: false, loader: { '.svg': 'text' }, legalComments: 'none' });
  const css = `${FONTS}\n${readFileSync(fileURLToPath(import.meta.resolve('@frd/ui/styles.css')), 'utf8')}\n${readFileSync(at('src/web.css'), 'utf8')}`;
  return new Map([
    ['/', { type: 'text/html; charset=utf-8', body: readFileSync(at('index.html')) }],
    ['/app.js', { type: 'text/javascript; charset=utf-8', body: Buffer.from(outputFiles[0]!.contents) }],
    ['/app.css', { type: 'text/css; charset=utf-8', body: Buffer.from(css) }],
  ]);
}
if (import.meta.main) {
  mkdirSync(at('dist'), { recursive: true });
  for (const [path, f] of await files()) { const name = path === '/' ? 'index.html' : path.slice(1); writeFileSync(at(`dist/${name}`), f.body); console.log(`Wrote apps/web/dist/${name}, ${Math.round(f.body.length / 1024)} KB`); }
}
