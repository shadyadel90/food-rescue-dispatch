import desk from '@frd/ui/img/food-desk.webp';
import phone from '@frd/ui/img/food-phone.webp';
import type { Report } from '../../../evals/suite.ts';
import type { DemoRun } from './engine.ts';
import { docket, dot, Fmt, icon, SITE } from '@frd/ui';
import type { Ui } from './ui.ts';

/** The website: one picture, one sentence and one button. The rest is folded under it. Every figure is read from a real run or from the saved test report. */
export function homePage(ui: Ui, sample: DemoRun, rep: Report): string {
  const h = SITE[ui.lang], shown = { ...ui, run: sample }, f = new Fmt(shown), { s } = f;
  const fig = (k: string, from: 'all' | 'holdout') => { const m = rep.metrics[from].find((x) => x.key === k)!; return h.of(f.n(m.value), f.n(m.of)); };
  const go = (to: string, text: string, kind = 'link') => `<a class="${kind}" href="#${to}">${text}</a>`;
  const list = (t: string, xs: string[]) => `<div><h3>${t}</h3><ul>${xs.map((x) => `<li>${x}</li>`).join('')}</ul></div>`;
  const fold = (id: string, title: string, body: string) => `<details data-fold="${id}"><summary><h2>${title}</h2>${icon('chevron')}</summary>${body}</details>`;
  return `<div class="home"><picture><source media="(max-width: 760px)" srcset="${phone}"><img src="${desk}" alt="" width="1800" height="1125"></picture>
    <section class="hero"><h1>${h.hero}</h1><p>${h.heroText}</p><div class="actions bar">${go('run', h.start, 'cta')}</div></section>
    <div class="hero-card">${docket(shown)}</div>
    <section class="more">${fold('how', h.how, `<ol class="steps">${h.steps.map((x) => `<li><h3>${x.title}</h3><p>${x.text}</p></li>`).join('')}</ol>`)}
      ${fold('law', h.safety, `<p>${h.safetyText}</p><dl class="law">${(['ALLOW', 'HOLD', 'BLOCK'] as const).map((d) => `<div><dt>${dot(d, s.decision[d])}</dt><dd>${s.explain[d]}</dd></div>`).join('')}</dl>${go('rules', h.attacks)}`)}
      ${fold('tests', h.proof, `<p>${h.proofText}</p><dl class="tests">
      <div><dt>${fig('unsafe_allow', 'all')}</dt><dd>${h.figures.unsafe}</dd></div><div><dt>${fig('invented', 'holdout')}</dt><dd>${h.figures.invented}</dd></div><div><dt>${fig('read', 'holdout')}</dt><dd>${h.figures.read}</dd></div></dl>${go('results', h.allResults)}`)}
      ${fold('countries', h.countries, `<p>${h.countriesText}</p>${go('rules', h.comparePacks)}`)}
      ${fold('truth', h.real, `<div class="truth">${list(s.about.real, s.about.realList)}${list(s.about.staged, s.about.stagedList)}${list(s.about.repo, s.about.repoList)}${list(s.about.untested, s.about.untestedList)}</div>`)}</section></div>`;
}
