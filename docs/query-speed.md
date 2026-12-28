# Query speed

Measured on 23 December 2026 with `EXPLAIN (ANALYZE, BUFFERS)`, on Postgres 16 in the cloud machine this was built on.

The data is invented: 100,160 offers over a year and about 485,000 audit entries, in four countries. Each area has ten branches and about 25,000 offers. One offer in 400 is still open. Every query runs as `frd_app` inside a person's scope, with row security on, or as `frd_timer`. Time is the median of five runs after one to warm the cache, planning included.

| What the API asks | ms before | ms after | Rows read before | after | Blocks before | after |
|---|---|---|---|---|---|---|
| Open offers, donor | 8.3 | 0.4 | 25,040 | 10 | 2,215 | 44 |
| Open offers, dispatcher | 7.8 | 0.5 | 25,040 | 10 | 2,215 | 44 |
| Open offers, charity | 7.7 | 0.4 | 25,040 | 10 | 2,235 | 36 |
| Open offers, volunteer | 7.5 | 0.3 | 25,040 | 10 | 2,223 | 28 |
| Open offers, admin | 7.7 | 0.4 | 25,040 | 10 | 2,215 | 44 |
| Closed offers, dispatcher | 85.4 | 1.9 | 25,040 | 252 | 11,331 | 396 |
| Closed offers, second page | 82.5 | 2.1 | 25,040 | 449 | 11,191 | 614 |
| Closed offers, volunteer | 80.3 | 2.1 | 25,040 | 478 | 18,555 | 688 |
| Closed offers, charity | 90.8 | 2 | 25,040 | 441 | 19,999 | 650 |
| Totals, 14 days | 8.2 | 1 | 25,040 | 905 | 2,187 | 41 |
| Totals, 90 days, whole area | 16.8 | 8.9 | 25,040 | 6,176 | 2,187 | 145 |
| Spreadsheet, 14 days | 8.1 | 1.6 | 25,040 | 905 | 2,187 | 939 |
| One offer | 0.2 | 0.1 | 1 | 1 | 4 | 4 |
| Audit trail of one offer | 0.1 | 0.2 | 7 | 7 | 5 | 4 |
| Changes by admins | 0.1 | 0.1 | 1 | 1 | 3 | 3 |
| Timer, nothing due | 0.2 | 0.2 | 0 | 0 | 42 | 3 |

Since 28 December 2026 row security also looks up, by its key, the offer that each entry of the trail belongs to. A trail of 8 entries then took 0.8 ms and 41 blocks.

Rows read counts what Postgres looked at, not what it returned. A block is 8 KB.

## The overview and the page of one area

Measured on 28 December 2026 with the same script: 100,203 invented offers and 598,419 audit entries. The overview is the one of the organisation with branches in two countries, about 25,000 offers over a year.

| What the API asks | ms | Rows read | Blocks |
|---|---|---|---|
| Overview, 14 days | 4.4 | 1,724 | 1,929 |
| Overview, 90 days | 15.8 | 9,565 | 9,693 |
| Right now, one area | 4.3 | 663 | 925 |
| Right now, all areas of an admin | 6.7 | 764 | 2,000 |

The overview counts from `offers_newest` and never opens a closed offer. Most of its blocks are looks, by key, at how many people were served. Only open offers are opened, to see which of them wait too long. The page of one area is two queries, added together here. It opens the open offers, and those of the last week that were received.

`EXPLAIN` shows a function as one box, so the rows inside it come from `auto_explain`, which is part of Postgres.

## What was slow

Every list and total read all 25,000 offers of the area. Three filters looked inside the stored state of the offer, which Postgres keeps compressed beside the table, so the closed lists opened thousands of them to show 50.

## What changed

- Three facts that the lists filter by are now columns: whether an offer counts, whether it is approved, and who carries it. Postgres fills them in from the state, so the two cannot disagree.
- `offers_newest` gives the newest first and holds all that totals need, so totals never open an offer.
- `offers_open` holds only the offers that still need somebody.
- `offers_volunteer` finds the runs of one volunteer.
- `offers_queue` is gone. Nothing used it well.
- The lists tell Postgres to follow the index. Behind row security it cannot see how many rows pass the branch check, guesses almost none, and would read the whole area and sort it.

Row security is unchanged, and every isolation test still passes.

## Repeat it

```sh
npm run query:speed            # 100,000 offers in a throwaway database
npm run query:speed -- 20000   # fewer
```

`apps/api/test/speed.test.ts` runs on every pull request with 20,000 offers. It fails when a query stops using its index or reads more rows than it needs. It does not check times, because those depend on the machine.

## Known limits

- A quiet branch in a busy area walks past its neighbours' offers to fill a page. An index by branch would fix that when an area has hundreds of branches.
- The overview grows with the days it is asked for and with the offers of the organisation. 92 days is the most.
- Nothing here measures many people at the same moment.
