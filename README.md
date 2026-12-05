# Our Little World — Version 2.0

A private, responsive, installable two-person PWA for memories and emotional connection. No public profiles, chat, advertising, or third-party analytics. Designed for mobile phones, tablets, laptops and desktops.

**Important: this is a standalone V2 replacement built from the requested product specification, not a verified modification of the original private repository.** The old source and schema were not available during development. Do not overwrite your live `main` branch until you have reviewed and tested V2. The new SQL uses only `couple_v2_*` tables and a separate private `couple-v2-media` bucket; it does not migrate or delete previous app memories or credentials. Keep the original project/branch and database backup. Old data can be migrated later after reviewing the original schema. This project contains no actual credentials.

## What's inside

- Two individual partner accounts; the initial values map `INITIAL_HER_PASSCODE` to Partner 1 and `INITIAL_ADMIN_PASSCODE` to Partner 2. They are not a single shared password. Both accounts authenticate, then one generates a short-lived one-time pairing code and the other confirms it. Pairing is stored in the database, independent of login sessions, reinstalls and device changes.
- After pairing each partner chooses their own display name and avatar. Both have the same management access, including `/admin`, shared banner, space name, relationship start date and tagline. Authors may edit/delete their own contributions, not the other partner's. Either may explicitly lock the shared space with their own passcode for safety.
- Responsive dashboard, seven independently saved themes, Polaroids, photo stories (permanent or 24 hours for the recipient, author retains archive), timeline, emoji/photo-sticker feelings, love notes, Open When letters, dated time capsules, song dedications, FM streams, special dates/countdowns, shared bucket list, reactions and notification inbox.
- Optional real Web Push with generic lock-screen notifications (the content stays inside the app). In-app notifications work without VAPID. New moments are fetched when the app opens/focuses and approximately every 15 seconds while visible. No instant chat.
- PWA manifest, icons, network-only service worker, and a non-sensitive offline notice. The service worker clears old origin caches on activation to avoid retaining previous private pages. An already open page can still show data previously rendered until refreshed; logout clears app state. This is not protection against screenshots or device access.
- Private server-mediated photos with browser-side compression, a 3 MB per-photo server limit, 1600 px maximum dimension, and no public asset URLs. Photos are supported; video uploads are deliberately not included in this release. Storage quotas are shared with other buckets in the same Supabase project. Removing a post removes its visibility, but unreferenced uploaded objects may remain in storage; do not remove bucket objects blindly. See the storage notes below.

## 1 — Protect the current app before changing anything

1. Keep a backup of the current GitHub `main` branch (for example, create a branch/tag named `backup-v1`). Keep any existing database export/backup securely outside GitHub.
2. Keep V1 deployed. Test V2 from a separate branch or a separate private GitHub repository and Vercel preview/project first. Never copy an old `.env` file into GitHub.
3. Extract the ZIP. The project root is the folder containing `package.json`, `app`, `lib`, `public`, and `supabase`. Upload the contents, not an extra nesting layer, to your replacement branch/repository. The release is a full project; mixing old app directories/routes with these files can cause conflicts.
4. If you do not have Git installed, use GitHub Desktop or create a separate private GitHub repository and upload the extracted project files. This is a safer way to test without replacing the existing live site. If using a branch in the existing repository, remove incompatible old files only on that branch after backing up V1.

## 2 — Add the V2 schema in Supabase

Existing Supabase project: `dgdxgqgkfwacgxhkvxij` (or use a separate Supabase project for isolated staging).

1. Open https://supabase.com/dashboard/project/dgdxgqgkfwacgxhkvxij/sql/new .
2. Open `supabase/01_install_v2.sql` from this ZIP, copy the entire file into a new SQL Editor query, and click Run. Do not run a reset/drop script. This installation is transactional and additive; it can be re-run.
3. Verify the `couple_v2_*` tables and the new `couple-v2-media` bucket. The bucket must remain private. The SQL revokes table and RPC access from browser roles, enables RLS, and creates a restrictive storage policy so anon/authenticated roles cannot read/write the V2 bucket even if the old application has permissive storage policies. Server access uses only the service-role key. Do not make this bucket public.
4. The two member records are seeded on the first successful login request using the existing environment variable names. The initial passcodes are salted and scrypt-hashed in Supabase. After seeding, environment changes do not reset existing passcodes; use in-app passcode changes. V2 does not read the V1 password records.

## 3 — Vercel settings

Set Framework Preset to **Next.js**; Node.js Version **24.x**; Root Directory the extracted project root; default install/build/output settings. `package.json` also sets Node 24.x. No custom build command is required (`npm run build`).

In Vercel → Project → Settings → Environment Variables, verify these five variables for the deployment environment you are actually using:

| Variable | Value |
|---|---|
| SUPABASE_URL | `https://dgdxgqgkfwacgxhkvxij.supabase.co` (or staging project's URL) |
| SUPABASE_SERVICE_ROLE_KEY | The corresponding project's existing service-role key; sensitive, server only |
| SESSION_SECRET | Existing strong secret (at least 32 random bytes, encoded); sensitive |
| INITIAL_HER_PASSCODE | Partner 1's strong initial passcode; sensitive |
| INITIAL_ADMIN_PASSCODE | Partner 2's distinct strong initial passcode; sensitive |
| APP_ORIGIN | Leave unset on the default Vercel URL; if using a custom single origin, set its exact HTTPS origin |

No `NEXT_PUBLIC_` secret variables. Never share your passwords/keys in a screenshot or commit them to GitHub. Existing production values may be reused if appropriate. If setting up a new environment, choose strong distinct passcodes (12+ characters recommended) and store them in your own password manager. If the two V1 passcodes were changed in the old app but not the environment, V2 will initially use the environment values, not the changed V1 database values.

For a **Preview** deployment, production-only variables do not apply. Prefer a separate Supabase test project and separate test credentials. If you intentionally use the same existing Supabase project with V2's isolated tables, preview and production V2 will share the same V2 database and pairing state. Never expose a test preview to strangers or reuse sensitive production credentials in public preview builds.

Deploy the test branch first. Review build logs and wait until Ready. Only then switch the existing live Vercel project to the verified V2 code/branch. Retain the V1 backup; production redeployment to V1 is the rollback option. Redeploy after environment changes. This ZIP contains dependency version ranges, not a lockfile; `npm install` generates a `package-lock.json`. Review and commit the generated lockfile after a successful test build for reproducibility. Vercel installs the dependencies when deploying.

## 4 — First login and pairing

1. On the first phone/computer choose Partner 1 and enter its initial passcode. Wrong slot/passcode combinations must be rejected.
2. Click Generate connection code. Privately share the one-time code with Partner 2 (not in GitHub, chat or screenshots). Valid for 15 minutes; generating a new one invalidates the previous one.
3. On a separate browser profile, incognito window or the other person's device, choose Partner 2 and enter its own passcode. Enter the connection code. The same partner who generated it cannot confirm it.
4. Once the second partner confirms, both users are linked. The first device updates on refresh or the next polling cycle. Each sets their own name and photo in Settings. Choose your shared banner and relationship date. Each chooses their own colour theme.
5. `/admin` opens Settings after authentication/pairing. Both accounts have the same permissions; this is intentionally different from the original home-only/admin-only architecture. Before pairing, private content and media APIs remain blocked. Old `/api/admin` is not part of V2.
6. Log out or reinstall safely: pairing persists in Supabase. Sessions expire after 30 days; sign in again with the same individual passcode. Changing a passcode revokes that partner's other sessions. Emergency privacy lock explicitly revokes both partners' sessions and requires a new mutual pairing; it retains stored content. Keep this safety escape hatch.

## 5 — Enable actual phone/desktop push notifications (optional)

The notification inbox works as soon as the schema and app are deployed. To receive OS notifications when the installed app is closed, add three more environment variables.

Using a computer with Node.js installed, open a terminal in this project's extracted folder. Run `npm install`, then `npm run push:keys`. (Or `npx web-push generate-vapid-keys`.) The command prints a VAPID keypair to your own local terminal. Do not share or commit it. Add to Vercel Production:

- `VAPID_PUBLIC_KEY`: generated public key.
- `VAPID_PRIVATE_KEY`: generated private key (mark Sensitive).
- `VAPID_SUBJECT`: `mailto:` followed by an email address you control.

Redeploy. Each partner opens Settings → Notifications & app → Enable phone notifications and accepts the browser permission. On iPhone/iPad use an iOS/iPadOS 16.4+ Home Screen web app; install from Safari first. Android Chrome and supported desktop browsers can request push permission. Delivery depends on OS/browser support, permission, network, and VAPID configuration; notification alerts contain only generic text. External radio/song URLs contact their respective providers only when played/opened, so choose trusted licensed sources. FM stations need actual HTTPS audio URLs; an ordinary station webpage is not an audio stream. No bundled copyrighted tracks or fictitious station streams are included.

## 6 — Optional local development

Node 24.x is the target. If you do not need local development, you can use Vercel only.

```sh
npm install
npm test
npm run dev
```

Create `.env.local` from `.env.example`, filling values privately. It is gitignored. Use a dedicated staging Supabase project. Open http://localhost:3000. Production build check: `npm run build`. Production `Secure` cookies require HTTPS, so do not use `npm start` on plain HTTP to test login; use the dev server or an HTTPS preview deployment.

## 7 — Acceptance checklist

### Security and data

- [ ] Two different initial passcodes accepted only for their matching partner slot; wrong slot and wrong passcode rejected.
- [ ] In two separate browser profiles, neither partner can view any private content before mutual pairing; the code creator cannot confirm their own code; incorrect/expired code rejected.
- [ ] Both paired partners can access `/` and `/admin`, set their own names and themes, update shared banner, post and react.
- [ ] Signed-out `GET /api/v2/state` reveals only `authenticated:false`; `/api/v2/history` and `/api/v2/media/<valid-id>` return HTTP 401 without a session. Before pairing those protected endpoints return 403. Check cross-origin POST rejection and no public bucket access.
- [ ] A copied photo path opened in a fresh incognito session is rejected. Other partner cannot access an unreferenced upload, expired story image, or locked capsule image via a guessed/known URL unless that same photo is also legitimately shared elsewhere.
- [ ] Time capsule body and media are hidden from recipient until unlock; verify network response too. Open When letters are voluntarily opened, not cryptographically sealed.
- [ ] Owner can edit/delete own post; other partner cannot edit/delete it. Reactions and shared bucket completion work for both.
- [ ] Passcode change rejects the other partner's passcode, invalidates that user's other devices, and persists after redeploy. Emergency lock revokes both sessions and private content requires re-pairing.
- [ ] Log out and confirm back button/reload does not restore private state. No private API response or photo is in Service Worker Cache Storage. Check an offline navigation displays the generic offline message.
- [ ] Existing V1 tables and bucket are unchanged; compare with backup.

### Responsive and content

- [ ] Android phone 360–430 px; iPhone Safari and installed PWA; tablet 768/1024 px portrait/landscape; laptop 1366 px and desktop 1920 px: navigation, cards, banners and modals fit without horizontal scrolling; keyboard and touch controls work.
- [ ] Each partner can upload a compressed photo, choose name, set personal theme, and change shared banner.
- [ ] Create a Polaroid, permanent story, 24-hour story, emotion, custom sticker, personalized note, Open When letter, time capsule, music dedication, authorized FM stream, special date and bucket item.
- [ ] Verify other device sees updates on focus/within a polling interval. Notifications appear in inbox; test OS push foreground/background and after logout if enabled.
- [ ] Install from Android Chrome / iPhone Safari Share → Add to Home Screen / supported desktop browser, verify icons and standalone display.
- [ ] Verify no sensitive content appears on device lock screen. Check notification permissions, privacy, offline handling and memory usage.

### Storage/operational notes

Photos are resized and re-encoded in the browser to JPEG, reducing bytes and removing most original metadata. Only JPEG/PNG/WebP signatures are accepted by the server, with a 3 MB limit. Vercel's default function payload limit is 4.5 MB; upload size is intentionally lower. HEIC photos depend on browser decoding; convert to JPEG if necessary. Original full-resolution photos and video are not preserved. Use Supabase Storage and Usage to monitor the project's shared Free quota; clean up unused objects carefully only after checking `couple_v2_media`, event `media_id`, member `avatar_id` and shared `banner_id` references. This release does not include an automatic garbage-collection job. Avoid deploying publicly accessible staging code with live secrets; keep the Supabase project healthy. Two-person authentication is application-level and not end-to-end encryption. Anyone who controls the Vercel/Supabase service role or hosting accounts can access stored data. This is not a formal security audit.

## 8 — What was and wasn't verified in the supplied release

- Pure Node tests cover password hashing and cross-passcode rejection, session/pair code construction, sealed/expired event logic, external URL and push endpoint filtering, image signature checks, and theme list. Run `npm test`.
- JSX/JS syntax and package/manifest JSON were checked locally. No dependency install was possible in the build environment (network DNS access to npm registry was unavailable); therefore the full Next.js production build, live SQL installation, authenticated Supabase integration, actual Web Push delivery and real-device responsive rendering **must be tested before replacing V1**.
- Original private source/README were inaccessible, so no original data migration or backward-compatibility guarantee is provided. New tables start empty. Existing `private-media` storage is untouched.

## Official documentation

- Next.js App Router: https://nextjs.org/docs/app
- Vercel Node.js runtime: https://vercel.com/docs/functions/runtimes/node-js/node-js-versions
- Vercel function limits: https://vercel.com/docs/functions/limitations
- Supabase Storage private buckets: https://supabase.com/docs/guides/storage/buckets/fundamentals
- Web Push library: https://github.com/web-push-libs/web-push
