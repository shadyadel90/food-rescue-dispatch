# iOS capture module

**Not compiled and not run.** No Swift toolchain was available where this was written. The files were only checked with a syntax parser. The one construct it could not read is `nonisolated(unsafe)` in `EncryptedOutboxStore.swift`, which needs Swift 5.10 or later.

First thing to do on a Mac:

```sh
cd ios/FoodRescueKit
swift test
```

Then build the `FoodRescueUI` and `FoodRescueStore` schemes for an iPhone in Xcode.

| Target | What it holds |
|---|---|
| FoodRescueCore | Outbox item, sync engine, token manager with one shared refresh, HTTP transport |
| FoodRescueStore | The outbox in SQLCipher, and its key in the Keychain |
| FoodRescueUI | SwiftUI capture and read-back screens |

Not built: voice recording, the camera, push notifications, background sync, Arabic translations of the screens, and a full app target. The server has no refresh endpoint, so the app has to sign in again when a token ends.
