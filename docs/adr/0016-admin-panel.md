# 0016. Admins manage people and branches, and the database checks them too

**Accepted, 23 December 2026**

## Why a decision was needed

Only a script could add a person or a branch. A product needs someone to do it from a screen, and that someone holds more power than anyone else in it.

## Decision

An admin manages what lies below their own place in the tree: one branch, or every branch of an area. They add people, set the role and the branch, make a new password, and close or open an account. They add a branch with its bakery and its charity, and correct both.

The page hides these screens from everyone else, the API refuses with 403, and Postgres refuses the write even if the API lets it through.

- Nobody changes their own role or branch, or closes their own account.
- The last admin of an area stays an admin.
- A new password is made by the server and shown once. The person has to choose their own before anything else works.
- A new role, branch or password, or a closed account, ends that person's sessions at once.
- Each change is written to the audit trail by a trigger, with ids and codes and no names. A first set-up with the owner's login has no signed-in person and is not written there.

An admin still cannot approve an offer or skip a rule. Those screens and commands do not exist for the role.

## Rejected

- **An invitation by email.** This project sends no messages. The admin passes the password on.
- **Deleting a person.** Approvals and receipts name them. Closing keeps the record and ends the access.
- **A separate admin site.** It would be a second sign-in and a second build, for three screens.

## What it costs

An admin who makes a new password for a dispatcher could sign in as them. The trail shows who made it and when, but nothing prevents it. A second factor would.

## Left out

Removing personal details from the screen (the database function exists), moving open offers when a person changes branch, changing a login, closing a branch, and adding a country or an area.
