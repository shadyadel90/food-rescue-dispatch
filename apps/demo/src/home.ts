import type { Report } from '../../../evals/suite.ts';
import type { DemoRun } from './engine.ts';
import { Fmt, SITE, docket, esc, icon, stamp } from '@frd/ui';
import type { Ui } from './ui.ts';

/** Isolate operational figures so Arabic sentences keep their punctuation. */
const ltr = (text: string, cls = '') => `<bdi dir="ltr"${cls ? ` class="${cls}"` : ''}>${esc(text)}</bdi>`;

/** The website. Every figure and every fact on it is read from a real run or from the saved test report. */
export function homePage(ui: Ui, sample: DemoRun, rep: Report): string {
  const h = SITE[ui.lang], shown = { ...ui, run: sample }, f = new Fmt(shown), { s } = f, l = sample.offer!.lines[0]!;
  const fig = (k: string, from: 'all' | 'holdout') => { const m = rep.metrics[from].find((x) => x.key === k)!; return h.of(f.n(m.value), f.n(m.of)); };
  const go = (to: string, text: string, kind = 'link') => `<a class="${kind}" href="#${to}">${text}</a>`;
  const proof = [`<blockquote dir="auto" lang="ar">${esc(sample.message)}</blockquote>`,
    `<p class="lines"><span class="pencil">${esc(f.item(l) + f.sep + f.amount(l))}</span><span class="ink">${esc(f.item(l) + f.sep + f.amount(l))}</span></p>`,
    stamp(sample.offer!.ruleReport!.decision, f), `<p class="code-line">${ltr(f.digits(sample.code!), 'pin')}<span class="note">${h.codeWord}</span></p>`];
  const list = (t: string, xs: string[]) => `<div><h3>${t}</h3><ul>${xs.map((x) => `<li>${x}</li>`).join('')}</ul></div>`;
  const fold = (id: string, title: string, body: string) => `<details data-fold="${id}"><summary><h2>${title}</h2>${icon('chevron')}</summary>${body}</details>`;
  return `<div class="home">
    <section class="hero"><div class="pitch"><h1>${h.hero}</h1><p>${h.heroText}</p><div class="actions">${go('run', h.start, 'cta')}${go('dashboard', h.openDesk)}</div><p class="small">${s.mode}</p></div>
      <figure>${docket(shown)}</figure></section>
    <section class="how"><h2>${h.how}</h2><ol>${h.steps.map((x, i) => `<li><div class="proof">${proof[i]}</div><h3>${x.title}</h3><p>${x.text}</p></li>`).join('')}</ol></section>
    <section class="law"><h2>${h.safety}</h2><p class="lead">${h.safetyText}</p>
      <ul>${(['ALLOW', 'HOLD', 'BLOCK'] as const).map((d) => `<li>${stamp(d, f)}<p>${s.explain[d]}</p></li>`).join('')}</ul>${go('rules', h.attacks)}</section>
    <section class="more">${fold('tests', h.proof, `<p>${h.proofText}</p><dl class="tests">
      <div><dt class="metric">${fig('unsafe_allow', 'all')}</dt><dd>${h.figures.unsafe}</dd></div><div><dt class="metric">${fig('invented', 'holdout')}</dt><dd>${h.figures.invented}</dd></div><div><dt class="metric">${fig('read', 'holdout')}</dt><dd>${h.figures.read}</dd></div></dl>${go('results', h.allResults)}`)}
      ${fold('countries', h.countries, `<p>${h.countriesText}</p>${go('rules', h.comparePacks)}`)}
      ${fold('truth', h.real, `<div class="truth">${list(s.about.real, s.about.realList)}${list(s.about.staged, s.about.stagedList)}${list(s.about.repo, s.about.repoList)}${list(s.about.untested, s.about.untestedList)}</div>`)}</section></div>`;
}
