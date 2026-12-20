# Expo SDK 58 setup

The mobile app is configured for Android and iOS with Expo SDK 58 and EAS Build.

Use `README.md` in this folder and `../docs/BUILD_AND_RELEASE.md` as the current setup instructions. The `app.json` file already carries the supplied EAS project ID, iOS bundle identifier and Android application ID.

The local npm lockfile included in the uploaded archive was invalid (85 bytes with no dependency records) and has been removed. Run `npm install` from this folder to generate a valid lockfile in an environment with npm registry access. Then run:

```bash
npm run typecheck
npm run doctor
npm test
```

Set the Supabase public URL and anon key in local `.env` and in each EAS environment. Do not include private provider credentials or signing keys in this folder.
