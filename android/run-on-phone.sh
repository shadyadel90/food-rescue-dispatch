#!/bin/sh
# Starts the API with invented data, then runs the app on the emulator that is already up. The password lives as long as this script.
set -eu
npm run -s app > api.log 2>&1 &
for i in $(seq 90); do grep -q 'Password for everyone' api.log && break; sleep 1; done
password=$(sed -n 's/.*Password for everyone: //p' api.log)
[ -n "$password" ] || { cat api.log; exit 1; }
# A phone that has just started may not reach this machine for a while, and the first sign-in would hang.
for i in $(seq 60); do adb shell 'printf "GET / HTTP/1.0\r\n\r\n" | toybox nc -w 2 10.0.2.2 8787' | grep -q '^HTTP/' && break; [ "$i" -lt 60 ] || { echo "The phone does not reach the API"; exit 1; }; sleep 1; done
echo "The phone reaches the API after $i tries"
# The home screen of a phone that has just started can still come up, over the app, and an app that is covered shows nothing new. So wait until it has stood still.
still=0; for i in $(seq 90); do if adb shell dumpsys window | grep mCurrentFocus | grep -qi launcher; then still=$((still + 1)); else still=0; fi; [ "$still" -ge 8 ] && break; sleep 1; done
echo "The home screen stood still for $still looks, after $i"
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w -e password "$password" app.stillwarm.test/androidx.test.runner.AndroidJUnitRunner | tee run.log
mkdir -p shots && adb pull /sdcard/Android/data/app.stillwarm/files/shots/. shots/ || true
if ! grep -q '^OK (' run.log; then grep -v Password api.log | tail -40; adb logcat -d -t 2000 TestRunner:S '*:E' chromium:V | tail -100; adb shell dumpsys window | grep mCurrentFocus; echo 'Was the screen held up?'; adb logcat -d -s Stillwarm:I | tail -60; adb logcat -d -s Choreographer:I OpenGLRenderer:I keystore2:V ActivityManager:W | tail -40; exit 1; fi
