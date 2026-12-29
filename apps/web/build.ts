import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { FONTS } from '@frd/ui/fonts';

/** The files that the API serves from its own address: the page, its code, its styles, the worker that shows a push, and what an iPhone needs to put the site on the Home Screen. */
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export async function files(): Promise<Map<string, { type: string; body: Buffer }>> {
  const bundled = async (entry: string, format: 'esm' | 'iife') => Buffer.from((await build({ entryPoints: [at(entry)], bundle: true, format, target: 'es2023', minify: true, write: false, loader: { '.svg': 'text' }, legalComments: 'none' })).outputFiles[0]!.contents);
  const css = `${FONTS}\n${readFileSync(fileURLToPath(import.meta.resolve('@frd/ui/styles.css')), 'utf8')}\n${readFileSync(at('src/web.css'), 'utf8')}`;
  return new Map([
    ['/', { type: 'text/html; charset=utf-8', body: readFileSync(at('index.html')) }],
    ['/app.js', { type: 'text/javascript; charset=utf-8', body: await bundled('src/main.ts', 'esm') }],
    ['/app.css', { type: 'text/css; charset=utf-8', body: Buffer.from(css) }],
    ['/sw.js', { type: 'text/javascript; charset=utf-8', body: await bundled('src/sw.ts', 'iife') }],
    ['/app.webmanifest', { type: 'application/manifest+json; charset=utf-8', body: readFileSync(at('app.webmanifest')) }],
  ]);
}
if (import.meta.main) {
  mkdirSync(at('dist'), { recursive: true });
  for (const [path, f] of await files()) { const name = path === '/' ? 'index.html' : path.slice(1); writeFileSync(at(`dist/${name}`), f.body); console.log(`Wrote apps/web/dist/${name}, ${Math.round(f.body.length / 1024)} KB`); }
}
