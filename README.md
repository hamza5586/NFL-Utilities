# NFL Utilities

Utility / energy monitoring logsheet for National Foods Ltd (manual entry, AI scan of paper sheets, consumption reports).

- **Computer:** open `app.html` in Chrome.
- **Android phone:** install `NFL-Utilities.apk` (simple phone layout: Scan, Readings, Running, Chemicals, Used).

Every push to `main` builds both automatically (GitHub → Actions → "Build Android APK"). The newest files are under **Releases → latest**.

## Develop
```
npm ci
npm run dev        # local
npm run build      # single-file build in dist/
npx cap sync android
```
