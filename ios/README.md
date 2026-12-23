# iPhone app

One SwiftUI app for bakers, dispatchers, charities, volunteers and admins, in Arabic and English, on the same API as the web app.

**Nobody has compiled or run it yet.** It was written on a machine with no Swift compiler. The files were checked with a syntax parser, and Node tests check that every word exists in both languages and that the API still sends what the app reads. Expect to fix some compile errors first.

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

Photos and voice, push notifications, sending in the background, lists that survive a restart without a connection, and iPad layouts. An admin adds people, makes passwords and closes accounts here. Roles, branches and the list of changes are in the web app.

## Look at these first on a phone

1. Arabic on an iPhone set to English: the back gesture and the bar follow the phone, not the app.
2. The largest text sizes, and VoiceOver through one whole run.
3. An offer written in flight mode, then the app closed and opened again.
