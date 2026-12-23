import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/** One HTML file with the code, styles, icons and fonts inside, so it runs from disk with no network. */
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const FONT = new URL('../../node_modules/@fontsource-variable/readex-pro/files/', import.meta.url);
const face = (script: string, range: string) => `@font-face{font-family:'Readex Pro';font-weight:160 700;font-display:swap;src:url(data:font/woff2;base64,${readFileSync(new URL(`readex-pro-${script}-wght-normal.woff2`, FONT)).toString('base64')}) format('woff2');unicode-range:${range}}`;

export async function page(): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [at('src/main.ts')], bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8', loader: { '.svg': 'text' }, legalComments: 'none', minify: true,
    plugins: [{ name: 'no-links', setup: (b) => { b.onLoad({ filter: /domain[\\/]src[\\/]packs[\\/][a-z]+\.ts$/ }, (a) => ({ loader: 'ts', contents: readFileSync(a.path, 'utf8').replace(/url: '[^']*'/g, "url: ''") })); } }],
  });
  const css = `${face('arabic', 'U+0600-06FF,U+0750-077F,U+0870-088E,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC')}${face('latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-200B,U+200F-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF')}\n${readFileSync(at('src/styles.css'), 'utf8')}`;
  const js = outputFiles[0]!.text.replace(/<\/script/gi, '<\\/script');
  return readFileSync(at('index.html'), 'utf8').replace('/*STYLE*/', () => css).replace('/*SCRIPT*/', () => js);
}

if (import.meta.main) {
  const html = await page(), out = at('dist/index.html');
  mkdirSync(at('dist'), { recursive: true }); writeFileSync(out, html);
  console.log(`Wrote apps/demo/dist/index.html, ${Math.round(html.length / 1024)} KB`);
  if (process.argv.includes('--serve')) {
    const port = Number(process.env['PORT'] ?? 4173);
    createServer((_q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }).listen(port, '127.0.0.1', () => console.log(`Open http://localhost:${port}`));
  }
}
