# 0015. One web app for five roles, served by the API

**Accepted, 23 December 2026**

## Why a decision was needed

The dashboard in the demo shows offers held in the page. The people who do this work need their own offers, from the database, on a phone as often as at a desk.

## Decision

One app. The role decides which offers a person sees and what they can do with each one. The API serves its three files, so there is one address, no cross-site setup and one thing to start.

It has no framework. Each screen is a function that returns HTML, as in the demo. The parts that both use, such as the docket, the facts form and the words, live in `packages/ui`.

The list looks for news every ten seconds. A form that someone is filling in is never drawn over. An offer written without a connection waits on the device under its own key, so the server makes one offer however often it arrives.

The session is kept for the tab and ends with it. The page may load its own files and talk to its own server, and nothing else.

## Rejected

- **A separate app for each role.** Five sign-ins, five builds, and most of the screen is the same docket.
- **React or another framework.** The page has one list and one open offer. The bundle is 162 KB, most of it the rules.
- **A cookie for the session.** Safer against a script in the page, but the iPhone app uses the same API with a token. The content policy allows no foreign script.
- **A push connection.** Ten seconds is soon enough for bread, and polling survives a bad signal.

## What it costs

A page that is open all day asks 8,640 times. Photos cannot be added in the app: without a live model nothing could read them.
