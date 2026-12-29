# Load check

`npm run load` starts the real server on a throwaway database, signs in 200 made-up people, and keeps the list and the inbox of each open for a minute, as the web page does every ten seconds. At the same time 20 offers go from the first message to the receipt, each with four people of its own.

**Measured here** on 29 December 2026: a cloud machine with 4 processors (Intel Xeon, 2.60 GHz), 15 GB of memory, Node 22.24 and Postgres 16 on the same machine. In milliseconds.

| What | Times | Half were under | 95 of 100 were under | Longest |
|---|---|---|---|---|
| Sign in, ten at once | 200 | 99 | 112 | 173 |
| Open list | 1,200 | 5 | 9 | 186 |
| Inbox | 1,200 | 6 | 10 | 186 |
| Make an offer | 20 | 223 | 267 | 275 |
| One step of a run | 140 | 159 | 257 | 286 |
| Read a code | 40 | 46 | 58 | 70 |

All 20 runs finished. No errors. The server used 169 MB at most.

## What this does not say

- **Nothing about the host.** A free plan has a small part of one processor, and its database is on another machine and sleeps. Expect it to be slower. It was not measured there.
- It is one minute with a small database. [Query speed](query-speed.md) covers a big one.
- The offline reader read the messages. A live model takes seconds.
- Everybody is on the same machine as the server, so there is no network and no TLS in these numbers.
- Postgres ran without waiting for the disk (`fsync=off`), as in the tests, so saves were quicker than on a database that keeps its data.
- The check looked for no limit. It says that this many people were served, not how many could be.

For other numbers: `npm run load -- <people> <runs> <seconds>`, with at least four people for each run.
