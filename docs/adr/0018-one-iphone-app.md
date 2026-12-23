# 0018. One iPhone app, with the words of the web app

**Accepted, 23 December 2026. Not yet proven on a Mac.**

## Why a decision was needed

Volunteers and bakers stand up while they work. They need the camera, the number pad and a queue that survives a lost signal, so a phone app comes after the web app.

## Decision

One SwiftUI app for all five roles. The role comes from the server, as in the web app.

- **No second set of words.** `npm run ios:words` writes them from the words of the web app. The server also sends each rule result as a sentence, so a rule is never explained in two ways.
- **No second set of rules.** The app knows which screen to draw for a status. What is allowed, the server decides.
- **Everything but the views is in one module** that needs no phone, so `swift test` covers it on a Mac.
- **An offer is saved before it is sent**, in an encrypted database with one file for each person. A phone that cannot keep it safely does not take it down at all, and says so.
- **The system font and controls.** The petrol accent, the docket, and pencil and ink come from the web app. The rest is what people know from their phone, and it follows their text size.

## Rejected

- **The web app in a frame.** It would be quick, and it loses the queue in the Keychain and the feel of the phone.
- **An app for each role.** Five to install and update, with the same docket in each.
- **A Mac in GitHub Actions.** Those minutes cost ten times as much. The owner asked for nothing that can be billed.

## What it costs

No compiler has seen the code. Node tests stand in for part of that: they check every word that a screen asks for, the lists of codes, and that the API still sends what the Swift tests read.
