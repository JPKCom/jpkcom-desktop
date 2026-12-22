# Deploying JPKCom Desktop

> How to put the desktop on a web server: which files, which headers, which server settings.
> © Jean Pierre Kolb — MIT License.

JPKCom Desktop is a set of static files. There is no build step and no server-side code: any web
server that can send a few headers will do. This page explains what the server has to do and ships
complete, tested configurations for five servers.

Contents

1. [Quick start](#1-quick-start)
2. [What to upload](#2-what-to-upload)
3. [At the web root or in a sub-folder](#3-at-the-web-root-or-in-a-sub-folder)
4. [HTTPS](#4-https)
5. [Security headers](#5-security-headers)
6. [Online services: opening the policy step by step](#6-online-services-opening-the-policy-step-by-step)
7. [MIME types](#7-mime-types)
8. [Caching](#8-caching)
9. [Folders that need special care](#9-folders-that-need-special-care)
10. [Server configurations](#10-server-configurations) — including [GitHub Pages](#github-pages)
11. [Offline use and installation (PWA)](#11-offline-use-and-installation-pwa)
12. [Checking a deployment](#12-checking-a-deployment)
13. [Troubleshooting](#13-troubleshooting)
14. [Updating to a new version](#14-updating-to-a-new-version)

---

## 1. Quick start

1. Edit `site/config.js` and `site/apps.js` (see the comments in both files) and check them with
   `npm run validate` (`tools/validate-manifest.mjs`: ids, references, urls, icons, texts per language).
2. Upload the runtime files ([§2](#2-what-to-upload)) to a folder on your server, either the web root
   or a sub-folder such as `/desktop/`.
3. Copy the configuration for your server from [`docs/server/`](server/) and replace `example.org`,
   the root folder and (where needed) the certificate paths:

   | Server | File |
   |---|---|
   | Apache 2.4 | [`server/apache.htaccess`](server/apache.htaccess) → `.htaccess` in the desktop's folder |
   | nginx | [`server/nginx.conf`](server/nginx.conf) → `/etc/nginx/conf.d/` |
   | Caddy 2 | [`server/Caddyfile`](server/Caddyfile) |
   | Ferron 3 | [`server/ferron.conf`](server/ferron.conf) → `/etc/ferron/ferron.conf` |
   | Ferron 2 | [`server/ferron.kdl`](server/ferron.kdl) → `/etc/ferron.kdl` |
   | static-web-server 2 | [`server/static-web-server.toml`](server/static-web-server.toml) |

4. If your site switches on online services (weather, DNS lookups, remote fortunes), add their hosts to
   the Content-Security-Policy ([§6](#6-online-services-opening-the-policy-step-by-step)).
5. Serve it over HTTPS and check the headers ([§12](#12-checking-a-deployment)).

To try the desktop locally first, `npm run serve` starts a server with the same headers
(`tools/serve.mjs`, see `--help` in its header for `--base`, `--connect`, `--frame`, `--wasm`,
`--geolocation`). It speaks plain HTTP and therefore sends the policy without `upgrade-insecure-requests`.

## 2. What to upload

Upload these files and folders, keeping their layout:

```
index.html
manifest.webmanifest
sw.js
assets/        the favicon and the app icons
locales/       the texts of every language
site/          your configuration, manifest, theme (site/theme.css) and content
src/           the desktop itself
LICENSE        (please keep it with the files)
CREDITS.md
```

`index.html` links `site/theme.css`. When you update an existing site, copy that file into your `site/`
(an empty file is fine) and do not delete it; otherwise every page load requests a missing stylesheet
(404) that blocks rendering.

Do **not** upload `node_modules/`, `tools/`, `tests/`, `docs/`, `.git/`, `package.json` or
`package-lock.json` — the desktop does not need them, and the configurations below do not hide them
for you (only dotfiles are refused everywhere). `site/vault/` holds sealed bookmark files only when you
use the vault module (they are created with `tools/seal-vault.mjs`; never upload its source JSON).

A site icon set (`site/icon-sets/`, §13 of the architecture) is uploaded like the rest of `site/`. Its
licence is yours to check: the project ships no third-party icon data, and a commercially licensed set must
never end up in a public repository or fork. The public `.gitignore` ignores `site/icon-sets/*` for that
reason; in your **private** site repository delete that line (or add `!site/icon-sets/<name>.json`) if the
set is to be tracked there.

### Supported browsers

| Browser | From version | Because of |
|---|---|---|
| Chrome, Edge and other Chromium browsers | 120 | nested CSS rules that begin with an element name |
| Firefox | 121 | `:has()` |
| Safari, on phones and tablets too | 17.2 | nested CSS rules that begin with an element name |

These versions are **derived, not tested**: the first ones that know every CSS and JavaScript feature the
desktop uses without a fallback, according to the browsers' published feature tables. Cascade layers,
container queries, `color-mix()` and the features of the scripts are older. The automatic checks run in the
current headless Chromium only.

An older browser usually starts the desktop but leaves out a part of the styles. The desktop then says so
("This browser is too old for this desktop") and lets the visitor go on; if it cannot start at all, the
start notice names the browser as the reason.

## 3. At the web root or in a sub-folder

Both work without changes to the files: every path inside the desktop is relative to the folder that
holds `index.html` (`https://example.org/` or `https://example.org/desktop/`).

- **The trailing slash matters.** `https://example.org/desktop` must redirect to
  `https://example.org/desktop/` — otherwise the browser resolves `site/…`, `sw.js` and the manifest
  against `/` and nothing loads. Every configuration below does this (most servers do it for directories
  on their own; the snippets keep it switched on).
- **The service worker's scope is the installation folder.** At the web root it sees the requests of
  the whole site, but it only keeps the desktop's own files (`index.html`, `manifest.webmanifest`,
  `assets/icons/`, `src/`, `locales/`, `site/`) and the pages the Reader opened; every other page of the
  site passes through untouched ([§11](#11-offline-use-and-installation-pwa)).
- **Several desktops on one origin** (for example `/desktop/` and `/demo/`) need different
  `namespace` values in their `site/config.js`, so that their stored settings, caches and events do not
  collide. Cache names already include the folder. Best are namespaces of which neither is the other plus
  `-…` (`desk-a` and `desk-b`, not `jpkdesk` and `jpkdesk-next`). From 1.4.0 on, a desktop tells its stored
  keys from those of such a longer namespace as soon as that one has stored a key it knows too (a setting,
  a consent), and leaves them out of its reset and storage figures (`docs/ARCHITECTURE.md` §14 "Whose
  keys"); earlier versions do not. That rule keeps a key when in doubt: a leftover of a module that was
  removed from the site and stored a name such as `reader-lang` (`<module>-<a name the desktop knows>`)
  looks like a longer namespace `<namespace>-reader`, and it and the module's other leftovers then stay
  through "Reset everything" (clear them in the browser's site data if needed).
- Paths in `site/config.js` and `site/apps.js` are relative to the installation folder; absolute paths
  (`/docs/…`) point to other content of the same site.

**Same origin = full trust.** Every page served from the desktop's origin (scheme, host and port) —
framed in a `web` window or opened directly in a tab — can read and change the desktop's stored data:
settings, notes, todos, the editor draft, the terminal history. It can also use a vault key that a
visitor chose to keep (IndexedDB) to decrypt the vault, and when framed it can drive the desktop
through its parent window. A sub-folder does not separate anything. So serve only fully trusted code on
that origin. Third-party games, demos and other foreign HTML belong on another origin (a subdomain such
as `apps.example.org`, added to `frame-src`, [§6](#6-online-services-opening-the-policy-step-by-step)),
or the app gets `sandbox: 'allow-scripts'` in `site/apps.js` (per app, or for every `web` window with
`wm.iframe.sandbox` in `site/config.js`) — **never** together with `allow-same-origin`, which lets
the framed page lift its own sandbox. The sandbox route has a cost: the framed page gets an opaque
origin, so its own storage does not persist, the desktop can no longer read its address and title (the
address bar and window title keep the app's defaults), and the desktop's keyboard shortcuts do not reach
into it. Web apps of this site with untrusted content: set `sandbox` (without `allow-same-origin`) and
leave `linkPaths` off (`docs/ARCHITECTURE.md` §5).

## 4. HTTPS

The service worker (offline use, installation), the vault (Web Crypto) and "My location" for the
weather (geolocation) only work in a **secure context**: HTTPS, or `http://localhost` /
`http://127.0.0.1` during development. Over plain HTTP the desktop still runs, without those features.

The configurations send `Strict-Transport-Security: max-age=31536000; includeSubDomains` (no `preload`
— that is a decision for the owner of the domain) and add `upgrade-insecure-requests` to the policy.
Caddy and Ferron obtain certificates themselves; for nginx, Apache and static-web-server point them at
your certificate files or put them behind a proxy that terminates TLS.

## 5. Security headers

The desktop runs under a strict policy: no inline scripts, no inline styles, no `eval`, no third-party
code. These headers are the contract (`docs/ARCHITECTURE.md` §5); every configuration sends all of them:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self' blob:; frame-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests
Permissions-Policy: accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()
X-Frame-Options: SAMEORIGIN
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Cross-Origin-Opener-Policy: same-origin
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

Why each part is there:

| Directive / header | Reason |
|---|---|
| `script-src 'self'`, `style-src 'self'` | everything is a file of the desktop; styles are set through the CSSOM, never as attributes |
| `img-src … data: blob:` | generated wallpapers and icons, images dropped from the visitor's device |
| `media-src 'self' blob:` | the audio and video players play the visitor's own files through blob URLs (nothing is uploaded) |
| `connect-src 'self' blob:` | the viewer reads dropped files through blob URLs; online services are added per site ([§6](#6-online-services-opening-the-policy-step-by-step)) |
| `frame-src 'self'`, `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN` | windows show pages of the same site in iframes — `DENY` would break them |
| `worker-src 'self'`, `manifest-src 'self'` | the service worker and the web app manifest |
| `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` | standard hardening |
| `Permissions-Policy` | nothing the desktop does not use; geolocation only when the site offers it ([§6](#6-online-services-opening-the-policy-step-by-step)) |
| `Cross-Origin-Opener-Policy: same-origin` | windows opened by the desktop cannot reach back into it (links open with `noopener` anyway) |

Pages that the desktop shows in its windows (the Reader's content, same-origin `web` apps) are fetched
or framed under the policy of **their** responses. If you serve your other site content with a stricter
policy (`frame-ancestors 'none'`, `X-Frame-Options: DENY`), it cannot open inside a window — the desktop
then opens it in a new tab. A framed page of the same origin is fully trusted: it reaches the desktop's
data and its parent window ([§3, "Same origin = full trust"](#3-at-the-web-root-or-in-a-sub-folder)).

## 6. Online services: opening the policy step by step

Everything that talks to another server is **off** by default (`services` in `site/config.js`), and each
visitor still has to agree before the first request. When you switch a service on, its host must also be
allowed in `connect-src` — otherwise the browser blocks the request. Each configuration lists these
extensions as commented lines next to the active policy; copy the policy line, add what you need, and
replace the active one.

| Feature | `site/config.js` | Add to the policy |
|---|---|---|
| Weather, provider `open-meteo` (worldwide) | `services.weather: true`, `weather.provider: 'open-meteo'` | `connect-src https://api.open-meteo.com` |
| Weather, provider `brightsky` (Germany) | `services.weather: true`, `weather.provider: 'brightsky'` | `connect-src https://api.brightsky.dev` |
| "My location" for the weather | `services.geolocation: true` | `Permissions-Policy: … geolocation=(self) …` |
| `dig`, `host`, `nslookup` in the terminal | `services.dns: true`, `terminal.doh: { url: 'https://dns.google/resolve', name: 'dns.google' }` | `connect-src https://dns.google` (the host of `terminal.doh.url`) |
| Fortune app, remote `jokeapi` | `services.fortune: true`, `fortune.remote: 'jokeapi'` | `connect-src https://v2.jokeapi.dev` |
| Fortune app, remote `uselessfacts` | `services.fortune: true`, `fortune.remote: 'uselessfacts'` | `connect-src https://uselessfacts.jsph.pl` |
| Fortune app, an online source from your own module | `services.fortune: true`, `fortune.remote: '<id>'` | `connect-src https://<its hosts>` |
| Full-text search with Pagefind | `search.pagefind: { path: … }` | `script-src 'wasm-unsafe-eval'` — see below (nothing else needs it) |
| `web` apps from another origin | an app with `kind: 'web'` and a foreign `url` | `frame-src https://apps.example.org` |

Example — weather (Open-Meteo) and the DNS commands switched on:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self' blob: https://api.open-meteo.com https://dns.google; frame-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests
```

Add only what you switch on: an allowed host that nobody uses is an open door for nothing. (The
configurations also name `https://geocoding-api.open-meteo.com` in a separate comment: only a place
search by name would need it — the shipped weather providers never call it.) The
settings section "Online services" of the desktop lists the services your site offers and their hosts.
For a local test the same extensions exist as `npm run serve -- --connect https://api.open-meteo.com,https://dns.google --frame https://apps.example.org --wasm --geolocation`.

**Pagefind and `'wasm-unsafe-eval'`.** The desktop imports `pagefind.js` into the page; Pagefind then
starts a worker from `pagefind-worker.js` in the same folder, and that worker compiles the WebAssembly.
A worker loaded from a URL runs under the policy your server sends with **that file**, not under the
page's. `'wasm-unsafe-eval'` is needed wherever the WebAssembly is compiled under a policy without it,
and where that is can change from one visit to the next:

- **In the worker** — under the policy sent with `pagefind-worker.js`. The configurations of
  [§10](#10-server-configurations) send the desktop's policy with every file they serve: with Apache, every
  file in the desktop's folder and below (a bundle such as `pagefind/` next to `index.html`); with nginx,
  Caddy, Ferron and static-web-server, every file of the host. A bundle your server sends without a policy
  (or with its own that allows WebAssembly) needs nothing for the worker; `worker-src 'self'` already
  allows it, it must be on the same origin.
- **In the page** — under the desktop's policy, whenever Pagefind falls back from its worker: the worker
  file is missing (Pagefind versions without `pagefind-worker.js`), blocked or fails, or it has not
  answered within 5 seconds. Pagefind 1.5 races the worker's start — downloading and starting
  `pagefind-worker.js` — against that timeout, so a slow connection alone triggers the fallback; the
  console then says "falling back to main thread". This is a runtime event in each visitor's browser, not
  a property of the deployment: a test on a fast connection that never falls back proves nothing.

So **keep `'wasm-unsafe-eval'` in the desktop's policy whenever `search.pagefind` is set**, and add it to
the policy sent with `pagefind-worker.js` if that is a different one. Leave it out of the desktop's policy
only if you accept that the search fails for visitors whose browser falls back. It allows compiling
WebAssembly only; it does not allow `eval`.

To check: open the search, type a word, and look at the console — a refused WebAssembly compilation
(`'wasm-unsafe-eval'`) names the policy that lacks it. `npm run serve` sends its policy with every file, so
a bundle it serves needs `--wasm`.

## 7. MIME types

| Extension | Content-Type | Why it matters |
|---|---|---|
| `.js`, `.mjs` | `text/javascript` | ES modules refuse to load with a wrong type (`nosniff`) |
| `.webmanifest` | `application/manifest+json` | many default MIME tables do not know it |
| `.css` | `text/css` | |
| `.json` | `application/json` | feeds, fortunes |
| `.svg` | `image/svg+xml` | icons |
| `.bin` | `application/octet-stream` | sealed vault files |

Text types (HTML, JS, CSS, JSON, the manifest) are sent with `charset=utf-8` by every configuration
and by `npm run serve`. The configurations also set the types that servers commonly get wrong (nginx still says `application/javascript` for `.js`, which browsers accept, but `text/javascript`
is the registered type).

## 8. Caching

The files carry no version in their names, so the configurations send `Cache-Control: no-cache` for
everything except images, fonts and media: browsers keep their copies but revalidate them on every use
(`ETag` / `Last-Modified` → `304 Not Modified`, a few hundred bytes). Without a service worker an update is
therefore visible on the next reload. With it (fast start, the default) visitors start from their offline
copy; the worker notices the update in the background and offers a reload — see
[the service worker](#11-offline-use-and-installation-pwa) below. Images, fonts and media get
`public, max-age=86400` (one day) — after replacing a wallpaper or icon under the same name, visitors may
see the old one for up to a day. The `404` of a missing image is not kept that long (Caddy's file sends it
with `no-cache`, Apache, nginx and Ferron without `Cache-Control`); only static-web-server's header rules
cannot tell the two apart, so there upload a new picture before the `site/config.js` that names it. Feeds,
fortunes and everything under `site/data/` and `site/content/` are data: the worker always asks your server
first, so a changed feed shows at once and never counts as a new version.

Do not put long `Expires`/`max-age` values on `.js`, `.css`, `.json`, `.html`, `manifest.webmanifest` or
`sw.js`: the ES modules import each other by name, so a stale copy of one file next to fresh copies of
the others can break the desktop. A parent configuration can add such values without you noticing: a
host-wide `mod_expires` rule (Apache) or an `expires` directive in nginx's `http { }` block. The Apache
snippet therefore switches `mod_expires` off for the desktop (`ExpiresActive Off`) and removes an
`Expires` header; the nginx snippet sets `expires off;` in its server block; static-web-server's built-in
caching table is switched off (`cache-control-headers = false`). Caddy and Ferron add no expiry headers on
their own. A CDN or proxy in front of the server can still add them — check with the `curl` lines of
[§12](#12-checking-a-deployment).

## 9. Folders that need special care

- **No directory listings anywhere.** The sealed vault files are named after a hash of the credentials:
  a listing would hand out the list of valid file names. All configurations switch listings off (Caddy:
  no `browse`; static-web-server: `directory-listing = false`; nginx: `autoindex off`; Apache:
  `Options -Indexes`; Ferron: `directory_listing` off).
- **`site/vault/`**: always revalidated (a re-sealed file must not come from a cache) and
  `X-Robots-Tag: noindex, nofollow, noarchive`. The service worker never caches these files.
- **`site/data/`**: feeds, fortunes and the data your own modules fetch at run time — served like the
  rest (no listing, revalidated). The service worker fetches these files network first (offline: the last
  copy) and a change never offers visitors a new version; the same holds for `site/content/` and for feeds
  outside the desktop's folder (`notify.feeds: { de: '/news/feed.json' }`). A visitor may run the previous
  code against your new data for one session: change a data format compatibly (add fields; a new file
  name for an incompatible format), and deploy code that knows a new icon before data that names it.
  Keep code (scripts your modules import) and theme images out of `site/data/` and `site/content/` (for
  theme images e.g. `site/theme/`); a site module's own folder may lie there and stays code.
- **Pagefind**: keep the bundle outside `site/` (e.g. `pagefind/` at the root — the worker leaves it
  alone). It is code (the search imports `pagefind.js`), so it does not belong under `site/data/` or
  `site/content/` either; anywhere in `site/` every rebuild of the index counts as a new version of the
  desktop.
- **Dotfiles** (`.git`, `.env`, `.htaccess`, …) are answered with 404 everywhere. Apache, nginx, Caddy
  and Ferron keep `/.well-known/` reachable (certificate challenges and similar); static-web-server has
  no such exception — `ignore-hidden-files` refuses `/.well-known/` as well (see its section in [§10](#10-server-configurations)).

## 10. Server configurations

All files live in [`docs/server/`](server/). Each one is complete on its own (no inherited headers) and
works for an installation at the web root and in a sub-folder without changes: the rules match the
desktop's paths wherever they are. Replace `example.org`, the root folder and certificate paths.

They were validated with the server's own checker where it has one, and by running each server in a
container and requesting the desktop at `/` and at `/desktop/`: redirect of `/desktop`, all headers and
the exact policy, MIME types, `Cache-Control` per file type, `304` on a conditional request, no listing of
`site/vault/`, `site/data/`, `src/`, `404` for dotfiles, `X-Robots-Tag` on vault files.

| File | Server | Validated with |
|---|---|---|
| [`server/apache.htaccess`](server/apache.htaccess) | Apache httpd 2.4.10+ | Apache 2.4.69 (`httpd -t`; requests over HTTP and HTTPS) |
| [`server/nginx.conf`](server/nginx.conf) | nginx 1.25.1+ (1.19+ with `listen … ssl http2` instead of `http2 on`) | nginx 1.31.6 (`nginx -t`; requests) |
| [`server/Caddyfile`](server/Caddyfile) | Caddy 2.7+ | Caddy 2.11.7 (`caddy validate`, `caddy fmt`; requests) |
| [`server/ferron.conf`](server/ferron.conf) | Ferron 3 | Ferron 3.0.0-rc.9 (`ferron validate`, `ferron doctor`; requests) |
| [`server/ferron.kdl`](server/ferron.kdl) | Ferron 2 | Ferron 2.8.1 (requests) |
| [`server/static-web-server.toml`](server/static-web-server.toml) | static-web-server 2.x | static-web-server 2.44.0 (start with TLS + HTTP redirect; requests) |

### Apache (`apache.htaccess`)

- Copy it as `.htaccess` into the folder that holds `index.html`. It needs `mod_headers`, `mod_mime` and
  `mod_alias` (Apache 2.4.10+ for `expr=` in `Header`); `mod_dir`, `mod_deflate`, `mod_brotli` are used
  when present. Dotfiles are refused with `RedirectMatch 404` (`mod_alias`, part of every standard
  Apache) on purpose without `<IfModule>`: should the module be missing, Apache answers `500` instead of
  serving `.git/` or `.env`.
- The host must allow the directives: `AllowOverride FileInfo Indexes Options=Indexes` (or `All`) for
  that folder. Without it Apache answers `500` — check the error log.
- `upgrade-insecure-requests` and HSTS are added only when `%{HTTPS}` is on. Behind a proxy that
  terminates TLS, change both conditions to `"expr=%{HTTP:X-Forwarded-Proto} == 'https'"`.
- Security headers that a parent `.htaccess` or the server config sets are replaced, not merged — two
  policies would both apply (`Header unset` removes the copies of plain `Header set`, `Header always set`
  writes the desktop's).
- `ExpiresActive Off` (when `mod_expires` is loaded; allowed by `AllowOverride Indexes`): hardening — a
  parent `ExpiresActive On` / `ExpiresByType` adds `Expires` and `Cache-Control: max-age`, which the
  header block (`Header set Cache-Control`, `Header unset Expires`) already replaces; with it switched
  off nothing depends on the order of the two modules. It stands in a `<Files "*">` section, like the
  headers, so it also wins over a parent's `<FilesMatch>`.
- In a `<VirtualHost>` or `<Directory>` block the same directives work as they are.

### nginx (`nginx.conf`)

- A complete site file for `/etc/nginx/conf.d/`: two `map` blocks (read inside `http { }`), an HTTP →
  HTTPS redirect and the HTTPS server.
- **Every header is set once at server level.** In nginx an `add_header` inside a `location` removes all
  `add_header` lines of the server block for that location; the values that depend on the path
  (`Cache-Control`, `X-Robots-Tag`) therefore come from the maps. When you add locations of your own,
  do not put `add_header` into them (or repeat the whole set there).
- `expires off;` at server level: an `expires` directive of the `http { }` block (a distribution default or
  a copied snippet) is inherited otherwise and adds `Expires` plus a second `Cache-Control` with `max-age`
  to the code.
- No `try_files $uri $uri/` for the desktop's folder: it would serve `/desktop` without redirecting to
  `/desktop/`, and every relative path of the page would break. nginx redirects directories itself;
  `absolute_redirect off` keeps that redirect relative (correct behind proxies).

### Caddy (`Caddyfile`)

- Automatic HTTPS: Caddy fetches the certificate and redirects HTTP to HTTPS.
- `file_server` without `browse` lists no directories and redirects `/desktop` to `/desktop/` itself.
- `?Cache-Control "no-cache"` sets the default only where the rule for images did not set a value,
  whichever order Caddy runs the `header` handlers in.
- **Keep deleting (`-`) and default (`?`) fields out of the main `header { … }` block.** A block that
  contains one is deferred as a whole until a handler writes the response — and `file_server`'s own error
  answers (any missing file, a wrong vault password) never pass through it, so they would go out without
  the security headers. That is why `header -Server` and `header ?Cache-Control` stand on their own, and
  `handle_errors` answers errors itself (the security headers set before stay, the `Server` header goes,
  `Cache-Control` is `no-cache` even for a missing image, and the answer is `text/plain` even for a missing
  `.json`, `.mjs` or `.webmanifest`).
- Caddy's own MIME table sends `.json` without a charset and does not know `.webmanifest`; the
  `@json`, `@manifest` and `@modules` lines set those types with `charset=utf-8`.

### Ferron 3 (`ferron.conf`) and Ferron 2 (`ferron.kdl`)

- Ferron 3 (currently released as release candidates) uses its own configuration format
  (`/etc/ferron/ferron.conf`, `ferron validate -c …`); Ferron 2, the stable line, uses KDL
  (`/etc/ferron.kdl`). Both files do the same.
- Both obtain the certificate for a host name automatically and redirect HTTP to HTTPS.
- Ferron 2: a block that sets a directive replaces every inherited entry of that directive — the
  conditional block for the vault therefore repeats the header snippet (`use "DESK_HEADERS"`).

### static-web-server (`static-web-server.toml`)

- Start with `static-web-server --config-file /etc/static-web-server/config.toml`.
- The built-in `security-headers` and `cache-control-headers` are switched off: their policy and caching
  do not fit; the `[[advanced.headers]]` entries set everything. Every entry whose glob matches adds its
  headers, a later match overrides the same header of an earlier one.
- TLS with your certificate files (`http2 = true`, plus the HTTP → HTTPS redirect), or `http2 = false` and
  another port behind a proxy that terminates TLS.
- `ignore-hidden-files = true` refuses **every** dotfile and dot-folder, `/.well-known/` included (checked
  with 2.44.0: 404). Obtain certificates with a DNS challenge or through the TLS proxy in front of it; if a
  file under `/.well-known/` must be served, set `ignore-hidden-files = false` and make sure the document
  root holds no other dotfiles (no `.git`, no `.env`).

### GitHub Pages

No server configuration here: the workflow [`.github/workflows/pages.yml`](../.github/workflows/pages.yml)
publishes the repository on every push to `main` (and when started by hand under *Actions*). It copies
the checked-out files into a folder without `.git`, `.github`, `node_modules`, `tests` and `tools`, adds
the policy to that copy of `index.html` and deploys the folder. There is no build step: the result is
exactly what the repository holds — for this repository the live demo at
<https://jpkcom.github.io/jpkcom-desktop/> with the shipped example site and every online service off.
Unlike [§2](#2-what-to-upload), the demo therefore also publishes `docs/`, `package.json`,
`package-lock.json` and the top-level files (README, CHANGELOG …). They hold nothing secret, and the demo
stays a complete copy of the repository.

**Setting it up (once):**

1. *Settings → Pages → Build and deployment → Source:* "GitHub Actions".
2. In a copy made from the template, also *Settings → Secrets and variables → Actions → Variables:*
   a repository variable `PAGES` with the value `true`. Without it the job is skipped (no failing runs),
   so copies publish nothing until their owner opts in.
3. Push to `main` or start the workflow by hand. The site appears at `https://<user>.github.io/<repo>/`
   — a sub-folder installation, which works without changes ([§3](#3-at-the-web-root-or-in-a-sub-folder)).

**The policy as a `<meta>` tag.** GitHub Pages cannot send response headers of your choice. The workflow
therefore writes the policy of [§5](#5-security-headers) into the published `index.html` as
`<meta http-equiv="Content-Security-Policy">`, directly after `<meta charset>` and before every
stylesheet and script (a `<meta>` policy only applies to what comes after it); the job fails if it cannot
place the tag there. The repository's `index.html`
stays unchanged. The tag carries the policy **without** `frame-ancestors`:

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self' blob:; frame-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests
```

Its limits, compared with a server of your own:

- **No `frame-ancestors`** — browsers ignore it in a `<meta>` policy and log an error, so the workflow
  leaves it out. Together with the missing `X-Frame-Options`, any other site can show the desktop in a
  frame.
- **No `Permissions-Policy`**, and none of the other headers of §5 (`X-Content-Type-Options`,
  `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Strict-Transport-Security`): the browser's defaults
  apply.
- **Only the desktop page is covered.** The service worker and other pages of the site (for example a
  same-origin `web` app) are delivered without a policy.
- **One origin for all Pages sites of an account.** Every site under `https://<user>.github.io` shares
  that origin and can read the others' stored data, including a kept vault key
  ([§3](#3-at-the-web-root-or-in-a-sub-folder): same origin = full trust). Host only code you trust
  there; a separate `namespace` per desktop only keeps their settings, caches and events from colliding.
- **Caching is GitHub's**, not the `no-cache` of [§8](#8-caching): right after a deployment a browser may
  still use an older copy for a few minutes.

For a public site with the full set of headers, use one of the configurations above. If your copy
switches on online services, add their hosts ([§6](#6-online-services-opening-the-policy-step-by-step))
to the policy in the workflow file as well.

### Other servers

Any server works that can (1) serve static files with the MIME types of [§7](#7-mime-types), (2) send the
headers of [§5](#5-security-headers) with every response, (3) redirect a directory without the trailing
slash, (4) list no directories, (5) send `Cache-Control` as in [§8](#8-caching) and (6) refuse dotfiles.

## 11. Offline use and installation (PWA)

With `pwa.enabled: true` (the default), HTTPS and `<link rel="manifest" href="manifest.webmanifest">` in
`index.html` (shipped; remove it only if you do not upload the PWA files), the desktop registers `sw.js` once the page has loaded and can be installed as an app
(Settings → General → "Install as an app", or the browser's own menu).

**The web app manifest** (`manifest.webmanifest`) is a static file: edit it when you rebrand the desktop.

| Field | Default | Notes |
|---|---|---|
| `name`, `short_name` | `JPKCom Desktop`, `JPK Desktop` | keep them in line with `brand.name` / `brand.shortName` |
| `description`, `lang` | English | one manifest serves every language |
| `start_url`, `scope` | `./` | relative to the manifest: works at the root and in a sub-folder |
| `theme_color` | `#1c2935` | keep it equal to `brand.themeColor` (`<meta name="theme-color">`) |
| `background_color` | `#0c1925` | the splash screen while the installed app starts |
| `icons` | `assets/icons/` | 192/512 px PNG and SVG, each as `any` and `maskable`; to use your own, replace `favicon.svg` and `maskable.svg` and run `npm run icons:pwa` (`tools/build-pwa-icons.mjs` renders the PNGs, including `apple-touch-icon.png`) |

**`index.html`** is static as well: its site-specific lines are what crawlers, link previews and
visitors without JavaScript see — the desktop overwrites only some of them at runtime. Edit them when
you rebrand or change the languages:

| Line | Default | Notes |
|---|---|---|
| `<html lang="en" dir="ltr">` | `en`, `ltr` | `defaultLang` and its direction (runtime sets the visitor's language) |
| `<title>`, `<h1 id="desk-title">` | `JPKCom Desktop` | `brand.name` (runtime overwrites both) |
| `<meta name="description">` | English | no-JS and crawler text, in the default language |
| `<meta property="og:title">`, `og:description` | as `<title>` and the description | what a messenger or social network shows for a shared link; change them together with the two lines above |
| `og:url`, `og:image` | in a comment | need absolute addresses, so nothing is preset: the public address of the desktop, and a picture of your own (about 1200 × 630 px, PNG or JPEG), e.g. `site/preview.png`. Without a picture the preview is text only |
| `<meta name="apple-mobile-web-app-title">` | `JPK Desktop` | keep equal to `brand.shortName` (runtime overwrites it from there) and the manifest's `short_name` |
| `<meta name="theme-color">` | `#1c2935` | equal to `brand.themeColor` (see the manifest table) |
| `<noscript>` | one `<p lang="en">`, one `<p lang="de">` | one `<p lang="xx">` per offered language; drop the ones you do not ship |

`<meta name="author">` and `generator` are the project credit — please leave them.

The shipped icons, the `jpk` glyph, the `jpkcom` logo, the default terminal art and the wallpaper
motifs `author-monogram`/`author-emblem` show the JPK monogram and the JPKCom logo. They are not MIT:
you may show them unchanged as the default brand, but not as your own logo
([CREDITS.md](../CREDITS.md#brand-assets-not-mit)). For your own identity, replace them through
`brand.glyph`, `brand.logo`, `brand.asciiLogo`, your own icon files and `wallpaper.motifs`.

There is deliberately no `id`: browsers resolve it against the origin, so two installations on one
origin would share an identity. Without it the identity is the `start_url`, which includes the folder.
Some mobile browsers take the home-screen icon not from the manifest but from
`<link rel="apple-touch-icon">` in `index.html`: `assets/icons/apple-touch-icon.png` (180 × 180).

**The service worker** (`sw.js`, a classic script at the installation root):

- *Fast start* (`offline.fastStart`, default `true`). The desktop's code is answered from the offline
  copy, so a repeat visit starts without waiting for the network. Data files — the feeds, the fortune
  files, `site/data/` and `site/content/` — are not part of this copy's version: they always come from your
  server first (the copy only offline), so a new feed item shows at once and never triggers "reload". A
  few seconds after each start (at most once a minute) the worker compares every copy of the desktop's code
  with your server — conditional requests, mostly `304 Not Modified`. When something changed it fetches a
  complete new copy in the background and the open desktop offers "reload"; the next start uses the new
  copy as a whole, never a mix of old and new code (data is always current). A visitor therefore sees an update one reload later than without a worker.
  When the check finds a change it first lets the browser look at `sw.js` again; a new `sw.js` (a new
  release, or a rollback to another worker) installs at once, and the check stops — also in the middle
  of fetching the copy — so the new worker never waits for it and no half copy is kept.
  The same check repairs the copy: when files of it are gone — another service worker of your site (an
  old one, or one in another folder) deleted every cache it did not know — it fetches the complete copy
  again; when your server still has the same code, the missing files simply join it and nothing is
  announced. A first installation that could not reach every file (a flaky connection) is completed the
  same way at the next start.
  The copy of `index.html` keeps the headers it came with. The check compares its policy headers
  ([§5](#5-security-headers)) as well: when you change only the policy on the server, a returning visitor's
  next start fetches it in the background and the start after that runs under it — without a "reload"
  offer, because no file changed.
  An answer that is another page instead of the file — a script or stylesheet that arrives as HTML, a
  redirect to a login page — does not get into the copy: the visitor keeps the desktop as it was. A redirect
  of the folder address to `index.html` is fine. A page your server sends **at the address of `index.html`
  itself** with status `200`, without a redirect, counts as your new `index.html`: with
  `fastStart: false` it is what the visitor sees offline until the next visit online, with fast start it is
  offered as a new version when the other files still arrive as usual. So send a maintenance page with
  status `503`, which is never kept.
- *Network first* (`offline.fastStart: false`, and always for data files and Reader pages). Online you get
  the deployed files; offline — or when the network takes longer than `offline.timeoutMs` (default 4000 ms)
  while a copy exists — the last good copy answers. A late network answer still refreshes the copy.
- *What it keeps:* the desktop itself (one copy of `index.html` whatever the query string, the manifest,
  `assets/icons/`, `src/`, `locales/`, `site/` without the vault folder) and up to `offline.maxPages`
  (default 80) pages the Reader opened; the oldest go first; data files (see *Fast start*) are kept the
  same way but always refreshed first.
- *What it never touches:* requests to other origins (online services), anything but `GET`, range
  requests (media seeking), answers sent with `Cache-Control: no-store` or `private` (mark personal or
  logged-in pages of your site that way — at a root install the worker sees every page), vault files, and navigations other than the desktop's own index — pages of
  the rest of the site and iframes of web apps go to the network as usual (they only reuse the
  navigation preload request, so there is no extra request).
- *Precache:* at installation it reads `site/config.js` (`importScripts`), starts at `index.html`, the
  boot scripts and the `index.js` of every core part, module and app in the configuration, and follows
  their imports (also the window code they load on demand; an import inside a comment does not count),
  `styles: [...]`, `windowStyles: [...]`, `precache: [...]`, `i18n: [...]`, stylesheet `url()`s, plus the
  strings of every offered language. Each file is fetched on its own; a missing file never breaks the
  installation. A file a module loads with a computed name must be listed in its descriptor's
  `precache: [...]` (the holidays module lists its region files) — otherwise it is kept the first time
  the page loads it online, and missing offline until then.
- *Updates:* browsers check `sw.js` **and** `site/config.js` for changes on every visit. A changed module
  list, language list or namespace installs a new service worker, which builds a fresh copy and deletes
  this installation's older caches — and only those (`<namespace>:<folder>:<version>`, `<namespace>:<folder>:pages`;
  for its own folder under any namespace, so changing `namespace` leaves no orphaned copies behind).
  Any other change of either file — a comment, `offline.timeoutMs`, `offline.legacyCaches` — also
  installs a new worker, which refreshes the existing copy in place; when that changed files an open
  desktop runs, the desktop offers "reload" as well.
  A new copy replaces the old one only as a whole: when the connection drops or the server answers with
  errors (5xx, `408`, `429`) for a code file meanwhile, the new worker is not installed, the visitor keeps
  the old copy — offline too — and the browser tries again at a later visit. Missing files (`404`) and data
  files such as a feed do not hold an update back; a code file that answers with a server error all the
  time does, so watch your server's log after a deployment.
  Without a `site/config.js` on the server (`404`) the worker uses the defaults, like the page. If you add
  the file later, visitors' workers read it from the next release of `sw.js` on.
- *Switching it off:* set `pwa: { enabled: false }`. The desktop stops registering the worker, and a
  worker that visitors still have from before deletes its caches and unregisters itself on their next
  visit. Visitors can also remove the offline copies themselves: Settings → Reset → "Offline copies".
  This works only while `sw.js` stays uploaded: the browser finds the change by downloading it again.
- *Replacing another service worker:* when your site had a service worker before this desktop, the
  browser replaces it only in one of two ways. **(a)** This desktop registers `sw.js` for the **same
  scope** (only while `pwa.enabled` is `true`; the old worker's script URL may differ). **(b)** When the
  **old worker's script URL lies in the installation folder** (next to `index.html`, for example
  `/sw.js` for a desktop in the web root), `sw.js` is served there; this also works with
  `pwa.enabled: false`, and the new worker installs, cleans up and unregisters itself. `sw.js` finds the
  installation and `site/config.js` next to its own URL: a copy in another folder (`/js/worker.js`, or
  `/sw.js` for a desktop in `/desk/`) cannot read your config, runs on the defaults and deletes none of
  the listed caches. For an old URL outside the folder, serve a small worker there that unregisters
  itself, and rely on (a) for the cleanup. With `pwa.enabled: false` keep `sw.js` uploaded until your
  visitors have come back once, or serve a self-unregistering worker at the old URL. A worker with
  **another scope** is never replaced: ship a worker at its old URL that unregisters itself. Same URL and
  scope is best, because installed home-screen apps then keep working.
  The old worker's caches are not this desktop's, so they are left alone unless you name them:
  `offline: { legacyCaches: ['oldsite-shell-*', 'oldsite-pages'] }` (exact names, or a prefix ending in
  `*`). They are deleted when the new worker takes over, again about 30 s later (the old worker may still
  finish requests and write to them), at every start of the desktop, and by Settings → Reset → "Offline
  copies". As long as an old worker at another script URL still controls the page, the desktop does
  not delete them, because that worker would only write them again. Only the desktop's worker that is
  in charge deletes them: once a newer worker installs, waits or takes over, it stops — so going back to
  the old worker (the old files, the old `sw.js` at the same URL) leaves its caches alone, and an open
  desktop page only asks its worker, which an old worker ignores. List only names your old code
  created: a prefix matches every cache of the origin that starts with it, other apps' caches included.
  Caches of this desktop (any folder, any namespace) are never touched this way. The old worker may
  hold copies of files this desktop never caches, such as the sealed vault file; listing its caches
  removes those as well.
  Adding or removing the key is an edit of `site/config.js` like any other: every visitor's browser
  installs the new worker, which checks every file once (mostly `304 Not Modified`), and the open
  desktop may offer a reload. The offline copy itself is kept. While the list is not empty, each start
  costs one look at the cache list; drop the entries once visitors of the old version no longer come
  back.

`offline: { maxPages, timeoutMs, fastStart, legacyCaches }` in `site/config.js` tunes the page cache (0
switches it off), the network timeout (500–60000 ms), the start strategy and the caches of an earlier
service worker to remove.

## 12. Checking a deployment

```sh
# Headers of the desktop page
curl -sI https://example.org/desktop/ | grep -iE '^(content-security|permissions|cache-control|expires|x-|strict|referrer|cross-origin)'

# The trailing slash redirect (expect 301/308 with Location: /desktop/)
curl -sI https://example.org/desktop | grep -iE '^(HTTP|location)'

# MIME types of a module, the manifest and the service worker
curl -sI https://example.org/desktop/src/boot/main.js | grep -i '^content-type'      # text/javascript
curl -sI https://example.org/desktop/manifest.webmanifest | grep -i '^content-type'  # application/manifest+json
curl -sI https://example.org/desktop/sw.js | grep -iE '^(content-type|cache-control)'

# Caching of the code: no-cache, and no Expires or max-age (a CDN or proxy in front can add them)
curl -sI https://example.org/desktop/src/boot/main.js | grep -iE '^(cache-control|expires)'   # no-cache only

# No listing of the vault folder (expect 403 or 404)
curl -s -o /dev/null -w '%{http_code}\n' https://example.org/desktop/site/vault/

# Error answers carry the headers too (expect 404 with content-security-policy and nosniff)
curl -sI https://example.org/desktop/does-not-exist.js | grep -iE '^(HTTP|content-security|x-content)'

# Dotfiles are refused (expect 404)
curl -s -o /dev/null -w '%{http_code}\n' https://example.org/desktop/.git/config
```

In the browser: open the developer tools, reload, and look at the console — a blocked request shows up
as a CSP violation that names the directive. *Application → Manifest* shows the parsed manifest and its
icons; *Application → Service workers* the worker and its scope; *Application → Cache storage* the copies.

## 13. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| "The desktop could not start", console: "Failed to load module script … MIME type" | `.js` served as `text/plain` or `application/octet-stream`: set the MIME types of [§7](#7-mime-types) |
| "The desktop could not start" with a reload button | a file the start needs did not load, or a script of the start failed: the console names it. Once after a deployment or on a bad connection a reload is enough; every time → the row above, or a file missing on the server ([§2](#2-what-to-upload)) |
| "This browser is too old for this desktop" | the visitor's browser lacks CSS the desktop is written in: [§2 → Supported browsers](#supported-browsers) |
| Blank desktop at `/desktop`, works at `/desktop/` | the server does not redirect to the trailing slash ([§3](#3-at-the-web-root-or-in-a-sub-folder)) |
| Console: "Refused to connect to https://api…" | the service is on in `site/config.js` but its host is missing in `connect-src` ([§6](#6-online-services-opening-the-policy-step-by-step)); after a change of the policy a returning visitor gets it with the second start ([§11](#11-offline-use-and-installation-pwa)) |
| "My location" does nothing | `Permissions-Policy` still says `geolocation=()`, or the page is not on HTTPS |
| A same-origin page will not open in a window | that page is sent with `X-Frame-Options: DENY` or `frame-ancestors 'none'` |
| Pagefind search fails with a WebAssembly error (sometimes, e.g. only on slow connections) | add `'wasm-unsafe-eval'` to `script-src` of the desktop's policy — Pagefind falls back to the page when its worker fails or starts too slowly ("falling back to main thread") — and of the policy sent with `pagefind-worker.js` ([§6](#6-online-services-opening-the-policy-step-by-step)) |
| No "Install" offer, no offline mode | not HTTPS; the `<link rel="manifest">` is missing in `index.html`; `pwa.enabled` is `false` |
| An update does not show up | a long `Cache-Control`/`Expires` on `.js`/`.css` somewhere in front of the desktop (host defaults such as a parent `mod_expires` or nginx `expires`, a CDN): send `no-cache` ([§8](#8-caching)) |
| Apache answers 500 | `AllowOverride` does not allow the directives of the `.htaccess`, or `mod_headers` / `mod_alias` is not loaded ([§10](#apache-apachehtaccess)) |
| nginx: headers missing on some files | an `add_header` inside a `location` hides the server-level ones ([§10](#nginx-nginxconf)) |
| "A new version is ready" after changing a data file | the file is outside the data folders: keep run-time data under `site/data/` (or `site/content/`); a file inside a module's folder, `site/apps.js`, `site/theme.css` or a wallpaper is code and is announced as a new version on purpose |
| "A new version is ready" after every rebuild of the search index | the Pagefind bundle lies in `site/`: move it outside `site/` (e.g. `pagefind/`) |

## 14. Updating to a new version

All files of the project belong to one version. Update them together, in your working copy, and upload
the result as a whole; replacing `src/` alone leaves an old service worker and missing texts behind.

| Files | What to do |
|---|---|
| `src/`, `assets/`, `sw.js`, `tools/`, `tests/`, `docs/`, `package.json`, `package-lock.json`, `LICENSE`, `CREDITS.md` | replace; put your own icons back into `assets/icons/` |
| `locales/` | replace the languages that ship with the project, keep the folders of your own languages |
| `index.html`, `manifest.webmanifest` | compare: take the new version and put your title, description, names and colours back in |
| `site/` | keep yours. New options are described in the new `site/config.js`; all of them are optional. `site/theme.css` must exist (an empty file is fine) |

Then

1. read the upgrade notes of every version in between in [`CHANGELOG.md`](../CHANGELOG.md);
2. `npm ci` (through `sfw`, see [CONTRIBUTING.md](../CONTRIBUTING.md#supply-chain)) and `npm run icons` —
   `src/icons/tabler.js` is generated and holds only the icons in use, so the one from the project does not
   know the icons of your `site/`;
3. `npm run preload`, `npm run i18n:check` (it lists new texts missing in your own languages) and
   `npm run validate`;
4. try it with `npm run serve`, then upload everything of [§2](#2-what-to-upload).

Visitors who have been there before get the new version as described in
[§11](#11-offline-use-and-installation-pwa): the desktop offers a reload when it is ready. A site that
keeps the project in Git can merge the new tag instead of copying; the table then tells which side wins
in a conflict.
