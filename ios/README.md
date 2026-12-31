# iPhone app

One SwiftUI app for bakers, dispatchers, charities, volunteers and admins, in Arabic and English, on the same API as the web app.

The screens follow look 1, as the web app does: one thing on a screen, three places at the bottom, one question at a time. The app asks about every kind of food that the rules know, and for food that has to stay cold or hot it asks for the temperature. A person types it, and nothing fills it in for them.

GitHub builds the app on a Mac for every change (`.github/workflows/phone.yml`) and walks through it on a simulated iPhone, in both languages. It has not been on a real iPhone yet, and VoiceOver has only been checked by Xcode's own audit. [The pictures](../docs/design/screenshots/iphone/README.md) come from that walk.

## First build, on a Mac with Xcode 16 or later

```sh
cd ios/FoodRescueKit && swift test          # everything but the views, no phone needed
```

```sh
npm install && npm run app                  # in the repository: the API on port 8787, prints the logins
open ios/Stillwarm.xcodeproj                # then run the Stillwarm scheme on a simulator with iOS 17 or later
```

Without opening Xcode:

```sh
xcodebuild -project ios/Stillwarm.xcodeproj -scheme Stillwarm -destination 'generic/platform=iOS Simulator' build
```

Sign in with branch `london`, login `donor-gb` and the password that `npm run app` printed. On a real iPhone, set your team under Signing, and set `STILLWARM_SERVER` in the target's build settings to an `https` address.

## Where things are

| Part | What it holds |
|---|---|
| `FoodRescueCore` | Models, requests, words, the queue, and `AppModel`: what the app knows and does. All tests are here |
| `FoodRescueStore` | The queue in SQLCipher, and its key and the session in the Keychain |
| `FoodRescueUI` | The screens |
| `Stillwarm` | The app itself: it joins the three and reads the server's address |

- `npm run ios:words` writes the words from those of the web app, so nothing is translated twice.
- `npm run ios:fixtures` writes the API answers that the Swift tests read.
- `npm run design:frames` draws the screens. They are drawings, not screenshots.

## What it does not do

Asking to join, the training cards, the quiz, picking another destination and the number of people served: those are on the web, and an applicant who signs in here is told so. Photos and voice, push notifications, sending in the background, lists that survive a restart without a connection, and iPad layouts. An admin adds people, makes passwords and closes accounts here. Roles, branches and the list of changes are in the web app.

## Look at these first on a phone

1. Arabic on an iPhone set to English: the back gesture and the bar follow the phone, not the app.
2. The largest text sizes, and VoiceOver through one whole run.
3. An offer written in flight mode, then the app closed and opened again.
