# Multi-country and multi-continent roadmap

This is a plan, not a rule change. **Every current and draft pack is `CONFIGURABLE_DEMO_POLICY`. None is legal or food-safety advice.** A qualified person in that country must approve a pack before real food moves.

Open notes with sources: [country-notes.md](country-notes.md). Pack table: [policy-packs.md](policy-packs.md). How to add a country: [handoffs/developer.md](handoffs/developer.md#add-a-country). Residency blueprint: [doc/SAD.md](../doc/SAD.md).

## What exists

| Pack | File | Status |
|---|---|---|
| Egypt | `packages/domain/src/packs/eg.ts` | Demo, unverified |
| European Union | `packages/domain/src/packs/eu.ts` | Demo, unverified. Berlin notes only |
| United Kingdom | `packages/domain/src/packs/gb.ts` | Demo, unverified. Scotland notes only |
| United States | `packages/domain/src/packs/us.ts` | Demo, unverified. Texas and Austin notes only |

Profiles today: `EG`, `GB`, `DE`, `US`. Residency labels: `me-central`, `eu-central`, `us-east`. Nothing is deployed.

## Gaps already named

### EU member states beyond Germany

[country-notes.md](country-notes.md) says other member states were not checked. The EU pack is used for the Berlin demo. Each new member state needs its own source read, date, and open-points list before anyone treats the EU pack as covering that state.

### Germany: charity notice and check owner

The BMEL guide says food past best before may be passed on if the business checks it and says the date has passed. The pack holds for a dispatcher check. **It does not write a notice for the charity.** Who performs the safety check in Germany is still open. Loose-food allergen information stays a Hold when unknown.

### Texas: donation label printing

25 TAC § 228.64 (Justia copy; the state site did not open) says donated food moved to another site carries its name, its source and its preparation date. The docket shows those three. **Nothing prints a label.**

Draft print spec, unverified, not implemented:

| Field | Source on the docket |
|---|---|
| Food name | Confirmed item |
| Source | Donor party name |
| Preparation / bake date | Confirmed bake time, local day |
| Allergens | Confirmed list, or "unknown" |
| Pack id and version | Rule result |

Print only after a person has confirmed facts. Do not print a reader draft. A Texas expert must confirm the statute text from an official source before any print path is built.

Austin organics and Travis County permit notes still change no rule. Recheck the 2021 fact sheet.

## Planned packs — all draft, all unverified

Do not add these packs to the engine until a country owner is named. If a stub is added earlier, its status must stay `CONFIGURABLE_DEMO_POLICY`, sources empty or marked unread, and the UI must say unverified.

| Region | Draft packs | Why later |
|---|---|---|
| GCC beyond Egypt | UAE, Saudi Arabia, and other Gulf states as separate packs | No sources read. Egypt is not a GCC stand-in |
| APAC | Start with one named country, not "Asia" | Date marks, allergen lists and donation rules differ |
| Latin America | Start with one named country | Same |
| Sub-Saharan Africa | Start with one named country | Same |

Each draft needs: `COUNTRY_PROFILES` row, residency label, pack file, Arabic and English strings, eval cases, demo place if shown, and expert sign-off. A language other than Arabic or English is a larger change.

## Data residency

Keep one database per residency label. Do not copy offer rows across labels. New continents likely need new residency values and a migration on `regions.residency`. See [doc/SAD.md](../doc/SAD.md).

## Sign-off gate

1. Sources read and dated.
2. Open points listed, including what was not found.
3. Qualified local reviewer approves the pack.
4. Live reader measured, if a model is used.
5. Privacy review and a named on-call person.

Until then the product stays a demo on invented data.
