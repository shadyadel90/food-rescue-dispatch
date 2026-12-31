# @frd/platform

Building blocks around the workflow. **No real provider is wired in**: channels and storage are interfaces, and the tests use fakes.

| File | What it does |
|---|---|
| `auth.ts` | Argon2id passwords in a small lane, sign-in code limits, session tokens, handover codes |
| `csv.ts` | A file for a spreadsheet, with text that looks like a formula kept as text |
| `log.ts` | One JSON line for each event, without what people wrote or who they are |
| `push.ts` | Web push: which addresses are allowed, the encryption and the signature |
| `notify.ts` | Tries channels in order, replaces an older queued note, stops at a spend cap |
| `media.ts` | Checks a file by its first bytes, quarantines it, sets a delete date, normalises voice with ffmpeg |
| `residency.ts` | Names the queue and storage for a country's data region |
| `h3-index.ts` | Zone cells for finding nearby volunteers |

Limits, queues and dead addresses are held in memory, so they reset with the process.
