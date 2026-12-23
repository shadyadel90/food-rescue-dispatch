import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { FONTS } from '@frd/ui/fonts';

/** One HTML file with the code, styles, icons and fonts inside, so it runs from disk with no network. */
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export async function page(): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [at('src/main.ts')], bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8', loader: { '.svg': 'text' }, legalComments: 'none', minify: true,
    plugins: [{ name: 'no-links', setup: (b) => { b.onLoad({ filter: /domain[\\/]src[\\/]packs[\\/][a-z]+\.ts$/ }, (a) => ({ loader: 'ts', contents: readFileSync(a.path, 'utf8').replace(/url: '[^']*'/g, "url: ''") })); } }],
  });
  const css = `${FONTS}\n${readFileSync(fileURLToPath(import.meta.resolve('@frd/ui/styles.css')), 'utf8')}`;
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
