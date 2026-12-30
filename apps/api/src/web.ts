import { existsSync, readFileSync } from 'node:fs';
import type { WebFile } from './app.ts';

/** The files that apps/web/build.ts writes. They are read once, so nothing a caller asks for reaches the disk. */
export function webFrom(dir: URL): Map<string, WebFile> | undefined {
  if (!existsSync(new URL('app.js', dir))) return undefined;
  const file = (path: string, name: string, type: string): [string, WebFile] => [path, { type: `${type}; charset=utf-8`, body: readFileSync(new URL(name, dir)) }];
  return new Map([file('/', 'index.html', 'text/html'), file('/app.js', 'app.js', 'text/javascript'), file('/app.css', 'app.css', 'text/css'), file('/sw.js', 'sw.js', 'text/javascript'), file('/app.webmanifest', 'app.webmanifest', 'application/manifest+json')]);
}
