# Kerb

Plan your run. A private Android app for drawing and measuring running routes on satellite, hybrid and plain maps.

## Build

Needs JDK 17, Gradle 8.11 and the Android SDK (platform 35).

    gradle assembleDebug

The app file appears in `app/build/outputs/apk/debug/`. The version is set in `version.txt`.

## Test

Serve this folder and open the tests page in a browser. Each line should start with `ok`.

    python -m http.server 8000 --bind 127.0.0.1

Then go to http://127.0.0.1:8000/tests/index.html

## Before making this public

- Satellite pictures come from Google's open tile server, which is not an official service. Replace it.
- Map credits are off. Turn on `MAP_CREDITS` in `app/src/main/assets/www/js/app.js` and list the map makers in the app.
