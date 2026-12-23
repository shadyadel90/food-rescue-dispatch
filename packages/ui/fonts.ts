import { readFileSync } from 'node:fs';

/** Readex Pro as data addresses, so a page that uses it loads nothing from outside. */
const FONT = new URL('../../node_modules/@fontsource-variable/readex-pro/files/', import.meta.url);
const face = (script: string, range: string) => `@font-face{font-family:'Readex Pro';font-weight:160 700;font-display:swap;src:url(data:font/woff2;base64,${readFileSync(new URL(`readex-pro-${script}-wght-normal.woff2`, FONT)).toString('base64')}) format('woff2');unicode-range:${range}}`;
export const FONTS = `${face('arabic', 'U+0600-06FF,U+0750-077F,U+0870-088E,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC')}${face('latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-200B,U+200F-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF')}`;
