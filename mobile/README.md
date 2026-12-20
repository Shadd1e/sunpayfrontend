# SunPay mobile app

Expo SDK 58 / React Native application targeting Android and iOS. Build and distribute with the EAS project already configured in `app.json`.

## Local setup

```bash
Copy-Item .env.example .env
npm install
npm run start
```

Required public variables:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

The `.env.example` contains the existing project's URL and public anon key from the supplied source. Do not add service-role keys, VTPass credentials, Flutterwave secret keys or Apple/Android signing files here.

## Checks

```bash
npm run typecheck
npm run doctor
npm test
```

The invalid empty package lock supplied with the uploaded ZIP was removed. `npm install` will generate a real `package-lock.json` once npm can reach the registry. Until then, use `npm install`, not `npm ci`.

## EAS builds

```bash
eas login
eas project:info
eas build --platform android --profile preview
eas build --platform ios --profile preview
```

Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in all EAS environments (`development`, `preview`, `production`). The preview Android profile outputs an APK. Production Android outputs an AAB. Keep Apple signing keys and certificates in EAS Credentials.

See `../docs/BUILD_AND_RELEASE.md` for the full build, submit and update workflow.
