#!/bin/sh
# Starts the API with invented data, then runs the app on the emulator that is already up. The password lives as long as this script.
set -eu
npm run -s app > api.log 2>&1 &
for i in $(seq 90); do grep -q 'Password for everyone' api.log && break; sleep 1; done
password=$(sed -n 's/.*Password for everyone: //p' api.log)
[ -n "$password" ] || { cat api.log; exit 1; }
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w -e password "$password" app.stillwarm.test/androidx.test.runner.AndroidJUnitRunner | tee run.log
mkdir -p shots && adb pull /sdcard/Android/data/app.stillwarm/files/shots/. shots/ || true
if ! grep -q '^OK (' run.log; then adb logcat -d -t 400 '*:E' chromium:V | tail -150; exit 1; fi
