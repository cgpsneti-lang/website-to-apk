# Website to APK

A small web service that wraps a public HTTPS website in an Android WebView app and builds a debug APK using Capacitor.

## Run locally

Requires Docker. Build and run:

```sh
docker build -t website-to-apk .
docker run --rm -p 10000:10000 website-to-apk
```

Open http://localhost:10000.

## Deploy on Render

Create a Docker web service from this repository. The service listens on the Render-provided PORT (default 10000) and exposes /healthz.

## Notes

- This generates a basic debug APK for testing and sideloading, not a Play Store-ready signed release.
- Each build receives a unique Android application ID.
- The target website must be publicly accessible over HTTPS.
- APK generation requires Android SDK downloads and a substantial amount of memory and build time. Render's free instance may not have enough resources; a paid instance may be required.
- The generated app loads the supplied website in an Android WebView. Website features that depend on browser-specific capabilities may need additional native configuration.
