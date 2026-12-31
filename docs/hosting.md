# Put the demo page online

The page is one HTML file with no server, no cookies and no network calls. **None of these has been run**: each needs an account that only the owner can sign in to, and each makes the page public.

| Host | Only the owner can | Then run, in the repository |
|---|---|---|
| Cloudflare Pages, free plan | Make an account, then approve `npx wrangler login` in the browser | `npm run demo:build && npx wrangler pages deploy --branch main` |
| Vercel, free Hobby plan | Make an account, then approve `npx vercel login` | `npx vercel deploy --prod` |
| GitHub Pages | Turn on **Settings, Pages, Source: GitHub Actions**. [A private repository needs a paid GitHub plan](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | `gh workflow run pages.yml` |

Start with Cloudflare Pages: it uploads only the built page, so the code stays where it is. Vercel uploads the repository to build it. Read each host's terms before you sign up.

`vercel.json` holds the security headers. `npm run demo:build` copies them to `dist/_headers` for Cloudflare Pages. GitHub Pages cannot set headers. A browser test opens the page with these headers.

**The web app is not covered.** It needs a server and Postgres. Take the image from the [latest release](https://github.com/shadyadel90/food-rescue-dispatch/releases) to any host that runs containers, or follow [Put it online](handoffs/runbook.md#put-it-online) for Render and Neon. Before real food, see the list [before a real pilot](handoffs/runbook.md#before-a-real-pilot).
