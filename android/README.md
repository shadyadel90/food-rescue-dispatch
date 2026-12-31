# Android app

One app for bakers, dispatchers, charities, volunteers and admins, in Arabic and English, on the same API as the web app and the iPhone app. Kotlin and Jetpack Compose, with no design library.

A build has no server address of its own, so it opens on **the sample**: invented people and food, with the real rules, workflow and offline reader of this repository running inside the app. Nothing is sent anywhere.

## Build it

You need Node 22.18, JDK 21 and the Android SDK 36.

```sh
npm ci && cd android
./gradlew :core:test :app:assembleDebug                                              # opens on the sample
./gradlew :app:assembleDebug -Pstillwarm.server=http://10.0.2.2:8787                 # an emulator beside `npm run app`
./gradlew :app:assembleDebug -Pstillwarm.server=https://example.org                  # a server has to have https
```

Every run of the [Android workflow](../.github/workflows/android.yml) keeps an APK that installs as it is (`stillwarm-debug-apk`), and pictures of the whole run on an emulator (`screens`).

## Where things are

| Part | What it holds |
|---|---|
| `core` | Plain Kotlin: models, requests, words, the queue, the questions, and `Desk`, which is what the app knows and does |
| `app` | The screens (`ui`), the encrypted files, and the web view that runs the sample |
| `node` | Takes the words, the questions for each food and the sample from the TypeScript of this repository at build time |

- No limit and no rule about food is written in Kotlin. A test looks for one.
- A person approves, always. The app offers the approval to a dispatcher who has not judged the food, never stores one to send later, and the server decides again.
- A written offer is saved on the phone first, encrypted with a key that cannot leave it. Only offers wait there.

## What it does not do

- No photos and no voice, like the iPhone app. No push notifications: it looks for news every ten seconds while it is open.
- No asking to join, no training cards or quiz, no other destination and no number of people served. Those are on the web.
- No release build. That needs a signing key, and the store needs an account.
- No one has checked it with TalkBack on a real phone.
