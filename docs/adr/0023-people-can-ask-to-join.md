# 0023. People can ask to join

**Accepted, 27 December 2026. Built, 27 December 2026**, for the server and the web app. The phones follow in part 4.

## Why a decision was needed

Only an admin can add a person, so nobody can come and help on their own. A volunteer gets no training before they carry food.

## Decision

**A public form on the web, and later on the phones**, for three kinds of applicant: a volunteer, a source or a destination. They choose an area from those that are open to join, a login and a password. An area is closed until its admin opens it.

**The account starts as an applicant.** This is a role of its own that no workflow command and no offer policy names. An applicant can sign in and sees the application and the training, nothing else. An admin approves or refuses. Approval gives the real role, and the database refuses an approval by anyone who is not an admin of that area.

**A volunteer reads five short cards and answers a quiz**: the code at the door, hot food hot and cold food cold, time on the road, torn or spoiled food, and what to do when something is wrong. The version and the time of the pass are kept. A volunteer cannot be approved without a pass.

**A place is applied for in the same way.** An admin checks it, puts it on the map in an area and approves the first person of that place with it.

The form counts tries in the database, as sign-in does, with 20 in 15 minutes for one area. It counts for the area and not for the login, because someone who floods the form brings a new login each time. **Nothing is sent to anyone**: an applicant signs in to see the answer.

Volunteers from before keep their role. They are shown the training and are not locked out.

## Rejected

- **Open the account at once.** A stranger would see where food waits and could take a run.
- **A check by email or text message.** No provider is wired in, and a wrong address would send to somebody else.
- **Ask for identity papers.** Very private, and nobody here could judge them.
- **Training outside the app.** Then nobody can say which version a volunteer read.

## What it costs

An admin has to look at applications, and an area with no active admin takes nobody in.

A flood of requests closes the form of that area for a while, for honest people too. Signing in goes on.

A refusal is final, and the login stays taken. An applicant who forgets the password has nobody who can set a new one, because no admin can change an applicant's account.

A quiz shows that somebody read five cards. It is no food-safety certificate, and the cards need an expert's sign-off with the rules.

Old phone apps do not know the applicant role, so until part 4 the form sends people to the web. Both phone apps now say so to an applicant who signs in, and asking to join stays on the web.

## AKF reference

01 (accounts, and tries that are counted). 02 invariant 4 and TC-SEC-05 (nobody raises their own role). 12 (what a carrier must know first).
