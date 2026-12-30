# Kerb

Plan your run. An Android app for drawing and measuring running routes on satellite, hybrid and plain maps.

## Build

Needs JDK 17, Gradle 8.11 and the Android SDK (platform 35).

    gradle assembleDebug

The app file appears in `app/build/outputs/apk/debug/`. The version is set in `version.txt`.

## Test

Serve this folder and open the tests page in a browser. Each line should start with `ok`.

    python -m http.server 8000 --bind 127.0.0.1

Then go to http://127.0.0.1:8000/tests/index.html

## Install

Download the `.apk` from the latest release and open it on your phone. Kerb checks for new versions in Settings.

## Maps and data

- Plain map, search and routes: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), with routing by FOSSGIS
- Satellite and hybrid: Google and its picture suppliers. This uses Google's open tile server, which is not an official service and may stop working.
- Backup satellite and hybrid, with your own free key: © Mapbox, © OpenStreetMap contributors, © Maxar
- Hills: [Open-Meteo](https://open-meteo.com/) and Copernicus
- Map display: Leaflet. Font: Inter. Their licences are in the app's `lib/leaflet` and `fonts` folders.

Kerb is not connected with or approved by any of them.
