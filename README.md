# Portfolio MERN

The Vite/React portfolio loads its Italian (`it`) and English (`gb`) content from
MongoDB through the Express API. The existing 3D portfolio presentation is kept;
authentication protects the private area at `/private`.

## Local setup

Create a root `.env` file with:

```env
MONGODB_URI=<your MongoDB connection string>
JWT_SECRET=<a long, random signing secret>
PORT=5000
```

Install dependencies, preview the seed input, then seed only missing locale
documents:

```powershell
npm install
npm run seed:content:dry
npm run seed:content
npm run dev
```

The seed command does not overwrite existing documents. To intentionally replace
both locale documents with the current `src/locales` JSON files, run
`npm run seed:content -- --replace`.

The development Vite server proxies `/api` to the backend on port 5000. On
Vercel, functions under `api/` expose the Express API as serverless endpoints.
Configure `MONGODB_URI` and `JWT_SECRET` in the Vercel project's Production
environment variables before deploying. The client uses the same-origin `/api`
path by default; set `VITE_API_URL` only when deploying the backend on another
host. Never set a public `localhost` API URL.

## Authentication

Public registration is disabled. To grant admin access to an existing account,
set `ADMIN_EMAIL` temporarily and run the promotion command; it fails rather
than creating a user when that email is not already in MongoDB:

```powershell
$env:ADMIN_EMAIL = "existing-user@example.com"
npm run promote:admin
Remove-Item Env:ADMIN_EMAIL
```

Sign in at `/login`; successful admin sessions can access `/private`. JWT signing
requires `JWT_SECRET` and expires after one day.

### Home Assistant (private area)

The existing `/private` page includes an authenticated Home Assistant card. Only
the configured owner's server-verified admin session can obtain the destination from the
`GET /api/auth/private` response. The endpoint sends `Cache-Control: private, no-store`.
The card remains disabled until both `HOME_ASSISTANT_URL` and `HOME_ASSISTANT_OWNER_EMAIL`
are set in the **server-side** environment. The owner email must match an existing admin account. For example, after the remote tunnel is configured and tested:

```env
HOME_ASSISTANT_URL=https://<protected-subdomain>.negrumarius.com/<dashboard-path>
HOME_ASSISTANT_OWNER_EMAIL=existing-owner@example.invalid
```

Only HTTPS on a dedicated, first-level subdomain of `negrumarius.com` other than `www` (default port, no credentials, query, or
fragment) is accepted. Do not use a VITE-prefixed variable, store Home Assistant
tokens here, or expose a Vercel proxy to the home network. Home Assistant and the
remote gateway must enforce their own authentication; the portal link is not SSO.
The link opens in a new tab without referrer information. The public portfolio
and its navigation remain unchanged. No database migration or locale reseed is required.

### Google owner sign-in

Create a Google OAuth **Web application** using the canonical portfolio host:

- Authorized JavaScript origin: `https://www.negrumarius.com` (if required)
- Authorized redirect URI: `https://www.negrumarius.com/api/auth/google-callback`
- Consent scopes: `openid email profile`; no offline access or other APIs.
- If the consent screen is in Testing, add only the intended owner as a test user.

Configure the server-side Vercel Production variables (do not use VITE-prefixed
variables, paste secrets in chat, or commit actual values):

```env
GOOGLE_CLIENT_ID=<OAuth client ID>
GOOGLE_CLIENT_SECRET=<OAuth client secret>
GOOGLE_SESSION_SECRET=<random secret of at least 32 bytes, distinct from JWT_SECRET>
GOOGLE_OWNER_EMAIL=<exact personal Google Gmail address>
```

All four are required. The Google sign-in button is disabled/hidden when the
configuration is missing or invalid. Sign in at the canonical host's `/login`.
The server exchanges the authorization code with Google using PKCE, verifies the
ID-token signature using Google's keys and checks issuer, audience, expiry,
nonce, verified email and the single configured owner's exact address. State is
bound to a short-lived HttpOnly/Secure/SameSite cookie. The portal session is a
separate host-only HttpOnly/Secure/SameSite cookie lasting up to 8 hours, signed
with an independent key. No Google access/refresh/ID tokens are stored, exposed
to the browser JavaScript, or logged by the application. Signing out clears the
session cookie. Changing owner email or the session signing secret invalidates
existing Google sessions.

Google authorization is restricted to the personal portal's read routes; it
does not create a MongoDB user or confer legacy administrator privileges. The
existing email/password routes and admin account remain unchanged. The Home
Assistant module still requires its separately configured owner and protected
HTTPS endpoint. Neither the portfolio login nor Google is a bypass of Home
Assistant's own authentication.

## Validation

```powershell
npm test
npm run build
```
