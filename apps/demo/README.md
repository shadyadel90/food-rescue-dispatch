# Demo page

The website, an eight step walkthrough, the dispatcher's dashboard, the rule packs and the test results, in one HTML file that makes no network request.

```sh
npm run demo         # http://localhost:4173
npm run demo:build   # writes apps/demo/dist/index.html
npm run test:e2e     # drives the built page in Chromium
```

`src/engine.ts` runs the same domain and gateway packages as the API, with memory in place of Postgres. It holds no rule of its own. The reader is the offline keyword reader, so the page never calls a model and never asks for a key.

| File | What it draws |
|---|---|
| `home.ts` | Website |
| `workspace.ts`, `trace.ts` | Walkthrough and the reader's trace |
| `desk.ts` | Dashboard |
| `pages.ts` | Rule packs and test results |

The docket, the facts form, the styles and every word are in [packages/ui](../../packages/ui), because the web app uses them too.

Anything a person typed goes through `esc` before it reaches the page.

If the browser tests cannot find a browser, set `CHROMIUM_PATH` to yours.
