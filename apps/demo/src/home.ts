import { FOOD_KINDS, KIND_OF, listPacks, type FoodKind } from '@frd/domain';
import type { Report } from '../../../evals/suite.ts';
import type { DemoRun } from './engine.ts';
import { Fmt, SITE, esc, icon, crate, verdict } from '@frd/ui';
import type { Ui } from './ui.ts';

/** In how many packs a food of this kind can clear with no review. */
const clears = (k: FoodKind) => listPacks().filter((p) => k === 'dry_bakery' || p.foods.some((r) => !r.review && r.items.some((i) => KIND_OF[i] === k))).length;
/** The website. The slip and every figure come from a real run or from the saved test report. */
export function homePage(ui: Ui, sample: DemoRun, rep: Report): string {
  const h = SITE[ui.lang], f = new Fmt({ ...ui, run: sample }), { s } = f, l = sample.offer!.lines[0]!;
  const fig = (k: string, from: 'all' | 'holdout') => { const m = rep.metrics[from].find((x) => x.key === k)!; return h.of(f.n(m.value), f.n(m.of)); };
  const go = (to: string, text: string, kind = 'link') => `<a class="${kind}" href="#${to}">${text}</a>`;
  const list = (t: string, xs: string[]) => `<div><h3>${t}</h3><ul>${xs.map((x) => `<li>${x}</li>`).join('')}</ul></div>`;
  const slip: [string, string][] = [[h.slip.from, esc(sample.place.donor[ui.lang])], [h.slip.to, esc(sample.place.receiver[ui.lang])], [h.slip.food, esc(f.item(l) + f.sep + f.amount(l))], [h.slip.checked, verdict(sample.offer!.ruleReport!.decision, f)]];
  return `<div class="home">
    <section class="hero">${crate()}<h1>${h.hero}</h1><p>${h.heroText}</p><div class="actions">${go('run', h.start, 'cta')}${go('dashboard', h.openDesk)}</div>
      <dl class="brief">${slip.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="note">${s.mode}</p></section>
    <section class="how"><h2>${h.how}</h2><ol>${h.steps.map((x, i) => `<li><span class="metric" aria-hidden="true">${f.n(i + 1)}</span><div><h3>${x.title}</h3><p>${x.text}</p></div></li>`).join('')}</ol></section>
    <section class="kinds"><h2>${h.kinds}</h2><p class="lead">${h.kindsText}</p><dl class="brief">${FOOD_KINDS.map((k) => `<div><dt>${h.kind[k]}</dt><dd>${clears(k) > 0 ? h.clears(f.n(clears(k)), f.n(listPacks().length)) : h.reviewed}</dd></div>`).join('')}</dl></section>
    <details class="fold" id="truth"><summary>${h.real}${icon('chevron')}</summary><div class="truth">${list(s.about.real, s.about.realList)}${list(s.about.staged, s.about.stagedList)}${list(s.about.repo, s.about.repoList)}${list(s.about.untested, s.about.untestedList)}</div></details>
    <details class="fold" id="proof"><summary>${h.proof}${icon('chevron')}</summary><p class="lead">${h.proofText}</p><dl class="figures">${([['unsafe_allow', 'all', h.figures.unsafe], ['invented', 'holdout', h.figures.invented], ['read', 'holdout', h.figures.read]] as const).map(([k, from, text]) => `<div><dt class="metric">${fig(k, from)}</dt><dd>${text}</dd></div>`).join('')}</dl>${go('results', h.allResults)}</details></div>`;
}
