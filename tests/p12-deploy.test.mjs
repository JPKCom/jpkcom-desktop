/* JPKCom Desktop — tests: web app manifest, PWA icons, server configuration snippets — © Jean Pierre Kolb — MIT License

   The five server snippets (six files: Ferron 2 and 3) must send the same header set as
   docs/ARCHITECTURE.md §5 and tools/serve.mjs; the manifest must work at the web root and in
   a sub-folder and point at icons that exist with the sizes it claims. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import vm from 'node:vm';
import { DEFAULTS } from '../src/core/config.js';
import { createI18n } from '../src/core/i18n.js';
import { GOOD_PATHS, BAD_PATHS } from './set-paths.mjs';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(resolve(PROJECT, p), 'utf8');

/* §5 of the architecture, in this order; production adds upgrade-insecure-requests */
const CSP = ["default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:", "media-src 'self' blob:",
	"font-src 'self'", "connect-src 'self' blob:", "frame-src 'self'", "worker-src 'self'", "manifest-src 'self'", "object-src 'none'",
	"base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"];
const CSP_PROD = [...CSP, 'upgrade-insecure-requests'].join('; ');
const PERMISSIONS = 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()';
const OPT_IN_HOSTS = ['https://api.open-meteo.com', 'https://geocoding-api.open-meteo.com', 'https://api.brightsky.dev', 'https://dns.google',
	'https://v2.jokeapi.dev', 'https://uselessfacts.jsph.pl'];

const SERVERS = {
	'docs/server/apache.htaccess': { comment: '#' },
	'docs/server/nginx.conf': { comment: '#' },
	'docs/server/Caddyfile': { comment: '#' },
	'docs/server/ferron.conf': { comment: '#' },
	'docs/server/ferron.kdl': { comment: '//' },
	'docs/server/static-web-server.toml': { comment: '#' }
};

/** Lines that are not comments */
const active = (text, comment) => text.split('\n').filter(l => !l.trim().startsWith(comment));

for (const [file, { comment }] of Object.entries(SERVERS)) {
	test(`${file}: complete header set, opt-in lines, caching, vault`, () => {
		assert.ok(existsSync(resolve(PROJECT, file)), `${file} exists`);
		const text = read(file);
		const live = active(text, comment).join('\n');
		assert.ok(text.includes('JPKCom Desktop') && text.includes('© Jean Pierre Kolb — MIT License'), 'file header');

		/* exactly one active CSP, the production one (Apache appends upgrade-insecure-requests on https only) */
		const csps = [...live.matchAll(/"(default-src [^"]+)"/g)].map(m => m[1]);
		assert.equal(csps.length, 1, `one active CSP in ${file}: ${csps.length}`);
		const expected = file.endsWith('.htaccess') ? CSP.join('; ') : CSP_PROD;
		assert.equal(csps[0], expected);
		if (file.endsWith('.htaccess')) assert.match(live, /edit Content-Security-Policy "\$" "; upgrade-insecure-requests" "expr=%\{HTTPS\} == 'on'"/);

		/* commented opt-in extensions */
		const comments = text.split('\n').filter(l => l.trim().startsWith(comment)).join('\n');
		for (const host of OPT_IN_HOSTS) assert.ok(comments.includes(host), `opt-in host ${host}`);
		assert.match(comments, /'wasm-unsafe-eval'/);
		/* … with its condition: needed whenever Pagefind is used — its worker runs under the policy sent with
		   pagefind-worker.js, and its fallback to the page (worker error or slow start) under this one */
		assert.match(comments, /'wasm-unsafe-eval' when the site uses the optional Pagefind search: its\n.*pagefind-worker\.js.*\n.*slow to start, in the page/);
		assert.match(comments, /frame-src 'self' https:\/\//);
		assert.match(comments, /geolocation=\(self\)/);
		/* no shipped provider calls the geocoding host: it stays out of the example policies */
		for (const line of text.split('\n').filter(l => l.includes('geocoding-api.open-meteo.com'))) {
			assert.ok(!line.includes('default-src'), `geocoding host only in its own comment: ${line.trim()}`);
			assert.match(line, /place search/);
		}

		/* the rest of §5 */
		assert.ok(live.includes(PERMISSIONS), 'Permissions-Policy without geolocation');
		for (const h of ['X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Cross-Origin-Opener-Policy', 'Strict-Transport-Security', 'X-Robots-Tag']) {
			assert.ok(live.includes(h), `${h} in ${file}`);
		}
		assert.match(live, /SAMEORIGIN/);
		assert.match(live, /nosniff/);
		assert.match(live, /strict-origin-when-cross-origin/);
		assert.match(live, /max-age=31536000; includeSubDomains/);
		assert.ok(!/preload/.test(live), 'no HSTS preload in a template');
		assert.match(live, /noindex, nofollow, noarchive/);
		assert.match(live, /site\/vault/);
		assert.match(live, /no-cache/);
		assert.match(live, /public, max-age=86400/);
		assert.match(live, /manifest\+json/);
		assert.ok(!/frame-ancestors 'none'|X-Frame-Options "?DENY/.test(live), 'iframes of the same origin stay possible');
		assert.ok(!/jpkc\.com/.test(text), 'no site-specific hosts');
	});
}

test('server snippets: directory listings off, dotfiles refused', () => {
	assert.match(read('docs/server/apache.htaccess'), /^Options -Indexes$/m);
	assert.match(read('docs/server/nginx.conf'), /^\s*autoindex off;$/m);
	assert.ok(!/\bbrowse\b/.test(active(read('docs/server/Caddyfile'), '#').join('\n')), 'Caddy without browse');
	assert.match(read('docs/server/ferron.conf'), /^\s*directory_listing false$/m);
	assert.match(read('docs/server/ferron.kdl'), /^\s*directory_listing #false$/m);
	assert.match(read('docs/server/static-web-server.toml'), /^directory-listing = false$/m);
	assert.match(read('docs/server/static-web-server.toml'), /^ignore-hidden-files = true$/m);
	assert.match(read('docs/server/static-web-server.toml'), /^redirect-trailing-slash = true$/m);
	for (const f of ['apache.htaccess', 'nginx.conf', 'Caddyfile', 'ferron.conf', 'ferron.kdl']) {
		assert.match(read(`docs/server/${f}`), /well-known/, `${f} keeps /.well-known/ reachable`);
	}
	/* Apache: mod_alias, outside any <IfModule> (mod_rewrite is optional: without it .git/ was served) */
	const htaccess = active(read('docs/server/apache.htaccess'), '#').join('\n');
	assert.match(htaccess, /^RedirectMatch 404 "\/\\\.\(\?!well-known\/\)"$/m);
	assert.ok(!/mod_rewrite|RewriteRule/.test(htaccess), 'no dotfile rule that depends on mod_rewrite');
});

test('server snippets: no expiry inherited from a parent configuration on the code', () => {
	/* Apache: mod_expires off inside <Files "*"> (wins over a parent's <FilesMatch>), outside the mod_headers block */
	const htaccess = active(read('docs/server/apache.htaccess'), '#').join('\n');
	assert.match(htaccess, /<IfModule mod_expires\.c>\n<Files "\*">\n\tExpiresActive Off\n<\/Files>\n<\/IfModule>/);
	assert.ok(htaccess.indexOf('ExpiresActive Off') < htaccess.indexOf('<IfModule mod_headers.c>'), 'not tied to mod_headers');
	assert.ok(!/ExpiresActive On|ExpiresByType|ExpiresDefault/.test(htaccess));
	assert.match(htaccess, /Header unset Expires/);
	/* nginx: expires off at server level, next to the Cache-Control map (an http-level expires is inherited otherwise) */
	const nginx = active(read('docs/server/nginx.conf'), '#').join('\n');
	assert.match(nginx, /^\texpires off;\n\tadd_header Cache-Control \$desk_cache_control;$/m);
	assert.ok(!/\bexpires (?!off)/.test(nginx), 'no other expires');
	/* static-web-server: its built-in max-age table stays off */
	assert.match(read('docs/server/static-web-server.toml'), /^cache-control-headers = false$/m);
	/* Caddy and Ferron set Cache-Control in their own site/host block and add no expiry */
	for (const [f, c] of [['Caddyfile', '#'], ['ferron.conf', '#'], ['ferron.kdl', '//']]) {
		assert.ok(!/\bexpires?\b/i.test(active(read(`docs/server/${f}`), c).join('\n')), `${f}: no expiry`);
	}
});

test('server snippets: a missing image is not cached for a day (static-web-server cannot tell: it says so)', () => {
	const caddy = active(read('docs/server/Caddyfile'), '#').join('\n');
	assert.match(caddy, /handle_errors \{[^}]*\n\t\theader Cache-Control "no-cache"\n/);
	/* nginx: add_header without "always" leaves error answers alone; the security headers need it */
	assert.match(active(read('docs/server/nginx.conf'), '#').join('\n'), /add_header Cache-Control \$desk_cache_control;/);
	assert.match(read('docs/server/static-web-server.toml'), /cannot depend on the status/);
});

test('nginx.conf names the version its http2 line needs, at its head and in the guides', () => {
	const nginx = read('docs/server/nginx.conf');
	assert.match(nginx, /^\thttp2 on;$/m);
	assert.match(nginx.slice(0, nginx.indexOf('\nmap ')), /nginx 1\.25\.1\+/);
	for (const f of ['docs/deploy.md', 'README.md', 'README.de.md']) assert.match(read(f), /nginx\s+1\.25\.1\+/, f);
});

test('README.md and README.de.md carry the server snippets unchanged', () => {
	for (const readme of ['README.md', 'README.de.md']) {
		const text = read(readme);
		for (const file of Object.keys(SERVERS)) {
			const src = read(file).replace(/\n$/, '');
			const head = src.split('\n').slice(0, 2).join('\n');
			const at = text.indexOf(head);
			assert.ok(at >= 0, `${readme}: ${file} found`);
			assert.equal(text.slice(at, text.indexOf('\n```', at)), src, `${readme}: copy of ${file}`);
		}
	}
});

test('server snippets: no version in the Server header, charset on text types', () => {
	const nginx = active(read('docs/server/nginx.conf'), '#').join('\n');
	assert.equal(nginx.match(/^\s*server \{/gm).length, 2);
	assert.equal(nginx.match(/^\s*server_tokens off;/gm).length, 2, 'server_tokens off in the redirect server too');
	for (const [f, q] of [['ferron.conf', ''], ['ferron.kdl', '"']]) {
		const text = read(`docs/server/${f}`);
		for (const [ext, type] of [['html', 'text/html'], ['css', 'text/css'], ['json', 'application/json'], ['webmanifest', 'application/manifest+json'], ['mjs', 'text/javascript'], ['js', 'text/javascript']]) {
			assert.ok(text.includes(`mime_type ${q}.${ext}${q} "${type}; charset=utf-8"`), `${f}: .${ext}`);
		}
	}
	const sws = read('docs/server/static-web-server.toml');
	for (const [glob, type] of [['**/*.{js,mjs}', 'text/javascript'], ['**/*.css', 'text/css'], ['**/*.json', 'application/json']]) {
		assert.ok(sws.includes(`source = "${glob}"\nheaders = { Content-Type = "${type}; charset=utf-8" }`), `static-web-server: ${glob}`);
	}
});

/* tools/serve.mjs as it really answers: start it on a free port and compare the response
   headers with the snippets — the same policy without upgrade-insecure-requests (plain http),
   the same Permissions-Policy, geolocation=(self) only with --geolocation */
async function freePort() {
	const srv = createNetServer();
	await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
	const { port } = srv.address();
	await new Promise(ok => srv.close(ok));
	return port;
}

async function serveHeaders(t, ...flags) {
	const port = await freePort();
	const child = spawn(process.execPath, [resolve(PROJECT, 'tools/serve.mjs'), '--port', String(port), ...flags], { cwd: PROJECT, stdio: 'ignore' });
	t.after(() => child.kill());
	for (let i = 0; i < 100; i++) {
		try {
			return (await fetch(`http://127.0.0.1:${port}/`, { method: 'HEAD' })).headers;
		} catch {
			await new Promise(ok => setTimeout(ok, 50));
		}
	}
	throw new Error('tools/serve.mjs did not start');
}

const sorted = v => v.split(', ').sort();

test('tools/serve.mjs sends the headers of the snippets (without upgrade-insecure-requests on http)', async t => {
	const h = await serveHeaders(t);
	assert.equal(h.get('content-security-policy'), CSP.join('; '));
	assert.equal(`${h.get('content-security-policy')}; upgrade-insecure-requests`, CSP_PROD, 'the snippets add only upgrade-insecure-requests');
	assert.deepEqual(sorted(h.get('permissions-policy')), sorted(PERMISSIONS));
	assert.equal(h.get('x-frame-options'), 'SAMEORIGIN');
	assert.equal(h.get('x-content-type-options'), 'nosniff');
	assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin');
	assert.equal(h.get('cross-origin-opener-policy'), 'same-origin');
});

test('tools/serve.mjs --geolocation: geolocation=(self) only on request', async t => {
	const h = await serveHeaders(t, '--geolocation');
	assert.deepEqual(sorted(h.get('permissions-policy')), sorted(PERMISSIONS.replace('geolocation=()', 'geolocation=(self)')));
	assert.equal(h.get('content-security-policy'), CSP.join('; '));
});

test('Caddyfile: no header block mixes plain fields with deferred (-, ?, >) operations', () => {
	/* such a block is deferred as a whole, and file_server's error answers (404) never see it */
	const lines = active(read('docs/server/Caddyfile'), '#');
	let block = null;
	for (const line of lines) {
		const l = line.trim();
		if (/^header(\s+@\S+)?\s*\{$/.test(l)) block = [];
		else if (block && l === '}') {
			const deferred = block.filter(f => /^[-?>]/.test(f));
			assert.ok(!deferred.length || deferred.length === block.length, `mixed header block: ${block.join(' | ')}`);
			block = null;
		} else if (block && l) block.push(l);
	}
	assert.match(lines.join('\n'), /handle_errors \{/, 'error answers drop the Server header too');
});

test('docs/deploy.md links every snippet and repeats the CSP', () => {
	const doc = read('docs/deploy.md');
	for (const f of Object.keys(SERVERS)) assert.ok(doc.includes(f.replace('docs/', '')), `deploy.md mentions ${f}`);
	assert.ok(doc.includes(CSP_PROD), 'the production CSP is spelled out');
	for (const host of OPT_IN_HOSTS) assert.ok(doc.includes(host), host);
	for (const line of doc.split('\n').filter(l => l.includes('geocoding-api.open-meteo.com'))) {
		assert.ok(!line.includes('default-src') && !line.startsWith('|'), `deploy.md: geocoding host only as a note: ${line}`);
	}
});

test('static-web-server: the /.well-known/ limitation is documented, not hidden', () => {
	assert.match(read('docs/server/static-web-server.toml'), /ignore-hidden-files has no exception: \/\.well-known\/ is refused too/);
	const doc = read('docs/deploy.md');
	assert.match(doc, /static-web-server has\s+no such exception/);
	assert.match(doc, /`ignore-hidden-files = true` refuses \*\*every\*\* dotfile/);
});

test('shipped docs: no third-party product wording, no local paths, no site-specific hosts', () => {
	for (const f of ['docs/deploy.md', 'docs/packages/p12-pwa-deploy.md', ...Object.keys(SERVERS)]) {
		const text = read(f).replaceAll('apple-touch-icon', '').replaceAll('apple-mobile-web-app-title', '');   // HTML names, not wording
		assert.ok(!/\b(?:Apple|macOS|Mac|iOS|Finder|Spotlight|Launchpad|Chuck Norris|chucknorris)\b/i.test(text), `${f}: glossary wording`);
		assert.ok(!/jpkc\.com/.test(text), `${f}: no jpkc.com`);
		assert.ok(!/\/home\/|\/tmp\//.test(text), `${f}: no local paths`);
	}
});

/* ---------- Manifest and icons ---------- */

const manifest = JSON.parse(read('manifest.webmanifest'));

test('index.html: the link preview says what the page says; address and picture are left to the site', () => {
	const html = read('index.html');
	const live = html.replace(/<!--[^]*?-->/g, '');
	const og = Object.fromEntries([...live.matchAll(/<meta property="og:([a-z]+)" content="([^"]*)">/g)].map(m => [m[1], m[2]]));
	assert.equal(og.type, 'website');
	assert.equal(og.title, /<title>([^<]*)<\/title>/.exec(live)[1]);
	assert.equal(og.description, /<meta name="description" content="([^"]*)">/.exec(live)[1]);
	for (const p of ['url', 'image']) {
		/* an example in a comment until a site fills them in — absolute, never the shipped brand icons */
		assert.ok(html.includes(`<meta property="og:${p}" content="https://`), `og:${p}`);
		if (og[p]) assert.ok(!/example\.org|assets\/icons/.test(og[p]), `og:${p}: ${og[p]}`);
		assert.ok(read('docs/deploy.md').includes(`og:${p}`), `deploy.md §11 lists og:${p}`);
	}
});

/** PNG width and height from the IHDR chunk */
function pngSize(file) {
	const b = readFileSync(resolve(PROJECT, file));
	assert.equal(b.toString('latin1', 1, 4), 'PNG', `${file} is a PNG`);
	return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

test('manifest: relative start_url and scope, neutral English name, brand defaults', () => {
	assert.equal(manifest.start_url, './');
	assert.equal(manifest.scope, './');
	assert.equal(manifest.id, undefined, 'no id: it would resolve against the origin and collide between sub-folder installs');
	assert.equal(manifest.name, DEFAULTS.brand.name);
	assert.equal(manifest.short_name, DEFAULTS.brand.shortName);
	assert.equal(manifest.theme_color, DEFAULTS.brand.themeColor);
	assert.equal(manifest.lang, 'en');
	assert.equal(manifest.display, 'standalone');
	assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
	assert.ok(!/jpkc\.com|Portfolio|Spiele/.test(JSON.stringify(manifest)), 'no content of the original site');
	assert.ok(!JSON.stringify(manifest).includes('"/'), 'no root-absolute paths');
});

test('manifest icons exist, are relative and have the sizes they claim', () => {
	const purposes = new Set();
	for (const icon of manifest.icons) {
		assert.ok(!/^\/|:\/\//.test(icon.src), `relative: ${icon.src}`);
		assert.ok(existsSync(resolve(PROJECT, icon.src)), `exists: ${icon.src}`);
		purposes.add(`${icon.purpose}:${icon.sizes}`);
		if (icon.type === 'image/png') {
			const [w, h] = pngSize(icon.src);
			assert.equal(`${w}x${h}`, icon.sizes, icon.src);
		} else {
			assert.equal(icon.type, 'image/svg+xml');
			assert.equal(icon.sizes, 'any');
			assert.match(read(icon.src), /^<svg [^>]*viewBox="0 0 512 512"/);
		}
	}
	for (const p of ['any:192x192', 'any:512x512', 'maskable:192x192', 'maskable:512x512', 'any:any', 'maskable:any']) assert.ok(purposes.has(p), p);
	assert.deepEqual(pngSize('assets/icons/apple-touch-icon.png'), [180, 180]);
});

test('maskable icons are full bleed (no transparent corners)', () => {
	const svg = read('assets/icons/maskable.svg');
	assert.match(svg, /<rect width="512" height="512" fill="url\(#g\)"\/>/);
	assert.ok(!/rx=/.test(svg), 'no rounded corners');
});

/* ---------- src/boot/preload.js (generated by tools/build-preload.mjs) ---------- */

test('preload: src/boot/preload.js parses and holds no control characters', () => {
	const text = read('src/boot/preload.js');
	assert.doesNotThrow(() => new vm.Script(text, { filename: 'src/boot/preload.js' }));
	assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text), 'only tab and newline below U+0020');
});

/** Runs the generated preload.js against a stub document → the <link>s it appends */
function runPreload(config, { base = 'https://example.org/desk/', languages = ['en'], search = '', stored = null } = {}) {
	const links = [];
	const document = {
		currentScript: { src: `${base}src/boot/preload.js` },
		createElement: () => ({ relList: { supports: () => true } }),
		head: { append: el => links.push({ rel: el.rel, as: el.as, href: el.href, crossOrigin: el.crossOrigin }) }
	};
	const sandbox = {
		document, URL, URLSearchParams, location: { search }, navigator: { languages, language: languages[0] },
		localStorage: { getItem: () => stored }, window: { DESKTOP_CONFIG: config }
	};
	vm.runInNewContext(read('src/boot/preload.js'), sandbox, { filename: 'preload.js' });
	return links;
}

test('preload: src/boot/preload.js hints each configured icon set as rel=preload as=fetch crossorigin', () => {
	const base = 'https://example.org/desk/';
	assert.deepEqual(runPreload({}).filter(l => l.as === 'fetch'), [], 'no set, no hint');
	const nine = Array.from({ length: 9 }, (_, i) => `site/icon-sets/s${i}.json`);
	const links = runPreload({ iconSets: [...BAD_PATHS, ...GOOD_PATHS, 'site/icon-sets/s0.json', ...nine] }, { base });
	const fetches = links.filter(l => l.as === 'fetch');
	assert.ok(fetches.every(l => l.rel === 'preload' && l.crossOrigin === 'anonymous'));
	const expected = [...new Set([...GOOD_PATHS, ...nine])].slice(0, 8).map(p => `${base}${p}`);
	assert.deepEqual(fetches.map(l => l.href), expected, 'valid ones once, in config order, at most 8');
	assert.ok(links.some(l => l.rel === 'modulepreload' && l.href === `${base}src/core/icon-sets.js`), 'the module is part of the boot graph');
	assert.ok(links.some(l => l.rel === 'preload' && l.as === 'style'), 'style hints still work');
	assert.deepEqual(runPreload({ iconSets: 'site/icon-sets/x.json' }).filter(l => l.as === 'fetch'), []);
});

test('preload: the start language it predicts is the one i18n detect() picks (shared matchLanguage)', () => {
	const config = { languages: ['de', 'en', 'fr', 'pt-BR'], defaultLang: 'en' };
	const i18n = createI18n({ ...config, load: async () => ({}) });
	/* the locale codes whose namespace files are hinted (not _meta.js): the start language's chain */
	const hinted = links => new Set(links.map(l => /\/locales\/([^/]+)\/(?!_meta\.js)[^/]+\.js$/.exec(l.href)?.[1]).filter(Boolean));
	const chainOf = lang => new Set([lang, lang.split('-')[0], config.defaultLang].filter(c => [...config.languages, 'en'].includes(c) || c === lang));
	const cases = [
		[['de-AT', 'en']], [['en-US', 'de']], [['fr-CA', 'de']], [['pt-PT', 'en']], [['ja', 'fr-CH']],
		[['ja']], [['DE-ch-1996']], [['de-x-private', 'fr']], [['en'], '?lang=fr'], [['en'], '', 'pt-BR']
	];
	for (const [languages, search = '', stored = null] of cases) {
		const expected = i18n.detect({ query: new URLSearchParams(search).get('lang'), stored, preferred: languages });
		assert.deepEqual(hinted(runPreload(config, { languages, search, stored })), chainOf(expected), `${languages} ${search} ${stored} → ${expected}`);
	}
	assert.equal(i18n.detect({ preferred: ['de-AT', 'en'] }), 'de', 'the 1.2.0 case: de-AT, en starts in German');
	/* the generated copy is the source, line by line (only the indentation differs) */
	const lines = text => text.split('\n').map(l => l.trim());
	const source = read('src/core/i18n.js').match(/^export (function matchLanguage\([^]*?\n\})/m)[1];
	const copy = read('src/boot/preload.js').match(/const matchLanguage = (function matchLanguage\([^]*?\n\t\t\});/)[1];
	assert.deepEqual(lines(copy), lines(source));
});
