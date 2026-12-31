# Firebase setup

## 1. Create the project

1. In the [Firebase console](https://console.firebase.google.com), create a project. Cloud Storage requires the Blaze plan.
2. **Authentication > Sign-in method:** enable Email/Password and Google. Under **Settings > Authorized domains**, add your site's domain.
3. **Firestore Database:** create in production mode.
4. **Storage:** create the default bucket.
5. **Project settings > Your apps:** add a web app and copy its config.

## 2. Configure

```sh
cp .firebaserc.example .firebaserc     # put your project ID in it
npx firebase login
npm run deploy:rules
```

In `.env`, fill in the `VITE_FIREBASE_*` values, `FIREBASE_PROJECT_ID` and `FIREBASE_STORAGE_BUCKET`, set `VITE_USE_EMULATORS=false`, and **delete the three `*_EMULATOR_HOST` lines**. The backend refuses to start with only some of them, or with any in production.

The web config is public by design; the rules protect the data. Anything secret stays in the backend. For local work against a real project, keep the service account key outside this folder and point `GOOGLE_APPLICATION_CREDENTIALS` at it.

## 3. Deploy

**Backend (Cloud Run or any Node host).** Run `npm run build -w server`, then `npm start -w server`, with `NODE_ENV=production`. Set `WEB_ORIGINS` to your site and `PUBLIC_API_URL` to the backend's address. Give its service account *Cloud Datastore User*, *Storage Object Admin* on the bucket and *Firebase Authentication Admin*. Set a request timeout of at least five minutes, because agents hold a call open while they walk.

**Web app.** Set `VITE_API_URL` (`https://...`) and `VITE_WS_URL` (`wss://.../live`), run `npm run build -w web`, then `npx firebase deploy --only hosting`. Firebase Hosting does not carry WebSockets, so the browser connects to the backend directly.

## 4. Before opening to the public

- Turn on App Check and Authentication email-enumeration protection.
- Set budget alerts and Firestore backups.
- Set `CLAMAV_HOST` if strangers can exchange files.
- Set `REDIS_URL` before running a second instance.
- For Google voices, enable the Cloud Text-to-Speech API and set `TTS_PROVIDER=google`.
