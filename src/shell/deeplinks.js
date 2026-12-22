/* JPKCom Desktop — deep links: the address bar shows the active window — © Jean Pierre Kolb — MIT License

   index.html#/<path>     opens a same-origin page the desktop way (router.openUrl:
                          a routed app — at that very location only when it takes one
                          from a link, see path= —, the Reader, or a new tab for files); the
                          desktop itself (root, index.html) and reserved folders
                          (config.vault.dir) are ignored (router.pageAllowed), so are
                          paths that cannot be pages ('/blob:…', '/data:…', '/../…')
   index.html#app=<id>    opens an app (not links: popups nobody asked for)
   index.html#app=<id>&path=/<p>
                          an app at a location of its own (only apps that allow it —
                          web: linkPaths; else its start page); the path follows the
                          #/<path> rules and the app's kind decides (acceptUrl, 'link')
   index.html#search=<q>  opens the search with a query (when a search module is loaded)

   Unknown &name=value parameters after app=<id> are ignored, so a later format
   still opens the app.

   The address bar always shows the active window; every new window is a
   history entry, so Back closes it (and Forward opens it again). The entry
   itself carries what it opened ({ desk: position, id, hash, trail }), so this
   also works after a reload. hash is what the address bar shows: it follows the
   active window. trail lists what this entry and the ones before it opened, as
   { id, open } with the hash that opens it again: with it several steps at once
   (the list of the Back button) close or open every window in between.
   Windows the session restored add no entries; a link in the address wins and
   opens on top of them ('desk:ready' runs the session first, then this). */

import { config } from '../core/config.js';
import { on } from '../core/bus.js';
import { registry } from '../core/registry.js';
import { launch, router } from '../core/router.js';
import { get as service } from '../core/services.js';

/* URL parsers read a backslash as '/' and drop tabs and newlines: '/\host' and '/<TAB>/host'
   would lead to another site. Hash data is untrusted (ARCHITECTURE §5). A page of this site
   has no scheme-like first segment ('/blob:…', '/data:…') and no dot segments ('/../x',
   also '%2e' — URL parsers read it as a dot): such paths are dropped. → raw | null */
function cleanHashPath(raw) {
	if (/[\\\u0000-\u001f\u007f]/.test(raw) || /^\/[^/?#]*:/.test(raw)) return null;
	if (/\/(?:\.|%2e){1,2}(?=[/?#]|$)/i.test(raw)) return null;
	return raw;
}

/**
 * What a hash asks for (pure, exported for tests):
 *   { path: '/x/' } | { app: 'id' } | { app: 'id', url: '/x/' } | { search: 'text' } | null
 */
export function parseHash(hash) {
	let raw = String(hash ?? '').replace(/^#/, '');
	if (!raw || raw.length > 2000) return null;
	try {
		raw = decodeURIComponent(raw);
	} catch {
		return null;
	}
	/* A bad path is dropped, not opened as an unavailable page */
	if (/^\/(?!\/)/.test(raw)) {
		const path = cleanHashPath(raw);
		return path ? { path } : null;
	}
	if (raw.startsWith('app=')) {
		const m = /^app=([a-z0-9][a-z0-9-]{0,63})((?:&(?!path=)[a-z][a-z0-9-]{0,31}=[^&]*)*)(?:&path=([\s\S]*))?$/.exec(raw);
		if (!m) return null;
		/* unknown parameters (m[2]) are ignored: a later format still opens the app */
		const path = m[3] && /^\/(?!\/)/.test(m[3]) ? cleanHashPath(m[3]) : null;
		return path ? { app: m[1], url: path } : { app: m[1] };    // a bad path is dropped: the app still opens
	}
	if (raw.startsWith('search=')) return { search: raw.slice(7, 207) };
	return null;
}

let quiet = false;     // windows opened or closed by the history itself add no entries
let started = false;   // nothing is written before 'desk:ready' (the session restores first)
let current = null;    // the state of the entry we are on

const base = () => location.pathname + location.search;
const wm = () => service('wm');

/* '#/<path>': the shortest form from which one decoding (parseHash) gives that very path back — the
   path as it is; with the '%' of ASCII escapes as '%25' ('%26', '%23', '%3F', '%2F', '%25' would turn
   into something else, letters like '%C3%A4' stay readable); with every '%' as '%25' */
function pathHash(path) {
	for (const hash of [`#${path}`, `#${path.replace(/%(?=[0-7])/g, '%25')}`]) {
		try {
			const url = new URL(parseHash(hash)?.path ?? '', 'https://site.invalid');
			if (url.pathname + url.search + url.hash === path) return hash;
		} catch { /* not a URL once it is decoded */ }
	}
	return `#${path.replaceAll('%', '%25')}`;
}

/**
 * The hash for a window (pure, exported for tests): '' | '#/<path>' | '#app=<id>&path=<path>' | '#app=<id>'
 *   { id, kind, transient, path (wm.locationOf), routedApp (router.route(path).app), startPath (of the start
 *     page, + query), accepted (wm.acceptUrl(app, path, 'link')) }
 * A page window: its page; another window: at its start page the path when it leads back to this very app;
 * elsewhere '&path=' when the app's kind accepts it from a link; else the app — never an address that
 * promises a location the link would not open.
 * '%' is written as '%25' where it is needed (pathHash) and always after '&path=': one decoding
 * gives the exact path.
 */
export function hashOf({ id, kind, transient = false, path = null, routedApp = null, startPath = null, accepted = null }) {
	if (transient) return '';
	if (path) {
		const atStart = path === startPath;
		if (kind === 'page' || (atStart && routedApp === id)) return pathHash(path);
		if (accepted && !atStart) return `#app=${encodeURIComponent(id)}&path=${path.replaceAll('%', '%25')}`;
	}
	return `#app=${encodeURIComponent(id)}`;
}

/** The shortest way back to what a window shows: '#/path', '#app=id&path=/path', '#app=id' or '' (dropped files). */
export function hashFor(win) {
	if (!win) return '';
	const path = wm()?.locationOf?.(win) ?? null;
	let routedApp = null;
	let startPath = null;
	let accepted = null;
	if (path && win.kind !== 'page') {
		try {
			routedApp = router.route(new URL(path, location.origin)).app ?? null;
		} catch { /* not a URL */ }
		const start = router.resolveUrl(registry.url(win.app) ?? '');
		startPath = start ? start.pathname + start.search : null;
		accepted = wm()?.acceptUrl?.(win.app, path, 'link') ?? null;
	}
	return hashOf({ id: win.app.id, kind: win.kind, transient: win.app.transient === true, path, routedApp, startPath, accepted });
}

/** Opens what a hash asks for. */
export function openHash(hash) {
	const want = parseHash(hash);
	if (!want) return;
	if (want.path) {
		/* Second guard: a deep link only ever opens something of this site */
		const url = router.resolveUrl(want.path);
		if (!url || router.isExternal(url)) return;
		/* Never the desktop itself (#/index.html) or a reserved folder (#/site/vault/…): ignored silently */
		if (!router.route(url).app && !router.pageAllowed(url.pathname)) return;
		router.openUrl(url.href, undefined, 'link');
	} else if (want.app) {
		const app = registry.get(want.app);
		if (app && app.kind !== 'launcher' && app.kind !== 'link' && registry.available(app)) {
			/* Second guard: the app's own kind decides about a linked path (an alias: its target's) */
			const target = app.alias ? registry.get(app.alias) ?? app : app;
			const url = want.url ? wm()?.acceptUrl?.(target, want.url, 'link') ?? null : null;
			launch(app.id, url ? { url } : {});
		}
	} else if (want.search != null) {
		service('search')?.open?.(want.search);
	}
}

function write(method, state, hash) {
	try {
		history[method](state, '', base() + hash);
	} catch { /* Safari: too many calls in a row */ }
	current = history.state;
}

/* How many entries of the trail an entry carries: more steps than this at once leave the older windows open */
const TRAIL = 50;

/** What an entry and the ones before it opened, oldest first (pure, exported for tests). An entry without a trail knows its own window. */
export function trailOf(state) {
	const list = Array.isArray(state?.trail) ? state.trail.filter(x => typeof x?.id === 'string' && typeof x.open === 'string') : [];
	if (list.length) return list;
	return typeof state?.id === 'string' ? [{ id: state.id, open: typeof state.hash === 'string' ? state.hash : '' }] : [];
}

/** The state of a new entry after prev (pure, exported for tests): the window it opened joins the trail. */
export const nextState = (prev, id, hash) => ({
	desk: (prev?.desk ?? 0) + 1, id, hash, trail: [...trailOf(prev), { id: id ?? '', open: hash }].slice(-TRAIL)
});

const same = (a, b) => {
	try {
		return decodeURIComponent(a) === decodeURIComponent(b);
	} catch {
		return a === b;
	}
};

/* Address bar = active window; the entry keeps its place in the history */
function sync() {
	if (!started) return;
	const win = wm()?.active?.() ?? null;
	const hash = win ? hashFor(win) : '';
	/* The window this entry opened moved on: Forward opens it where it was */
	const trail = trailOf(current);
	const own = trail.at(-1);
	const moved = !!own && own.id === win?.app.id && own.open !== hash;
	if (moved) trail.splice(-1, 1, { ...own, open: hash });
	if (moved || !same(location.hash, hash)) write('replaceState', { ...current, hash, trail }, hash);
}

/** An absolute link to a window — config.site.origin when the site sets its public origin. */
export function linkFor(win) {
	let origin = location.origin;
	if (typeof config.site.origin === 'string' && /^https?:\/\/[^/\s]+$/i.test(config.site.origin.replace(/\/$/, ''))) {
		origin = config.site.origin.replace(/\/$/, '');
	}
	return new URL(base() + hashFor(win), origin).href;
}

function onPop(e) {
	const to = e.state;
	quiet = true;
	try {
		if (!Number.isInteger(to?.desk)) {
			/* A link typed into the address bar: open it and give the entry a place */
			openHash(location.hash);
			write('replaceState', nextState(current, wm()?.active?.()?.app.id ?? null, location.hash), location.hash);
		} else if (current && to.desk < current.desk) {
			/* Back: the windows of the entries left behind close, the last one first */
			for (const { id } of trailOf(current).slice(to.desk - current.desk).reverse()) {
				const win = wm()?.get?.(id);
				if (win) wm().close(win);
			}
			current = to;
		} else if (current && to.desk > current.desk) {
			/* Forward: they open again */
			for (const { open } of trailOf(to).slice(current.desk - to.desk)) openHash(open);
			current = to;
		} else {
			current = to;
		}
	} finally {
		quiet = false;
	}
	sync();
}

/** After the session came back: a link in the address wins and comes to the front. */
export function start() {
	if (started) return;
	const had = history.state;
	quiet = true;
	try {
		if (location.hash) openHash(location.hash);
	} finally {
		quiet = false;
	}
	started = true;
	current = Number.isInteger(had?.desk) ? had : { desk: 0, id: null, hash: '' };
	write('replaceState', current, location.hash);
	sync();
}

export function initDeeplinks() {
	on('window:open', ({ win, restore } = {}) => {
		if (!started || quiet) return;
		if (restore || !win) {
			sync();
			return;
		}
		/* Dropped files get an entry too (no hash): Back closes them */
		const hash = hashFor(win);
		write('pushState', nextState(current, win.app.id, hash), hash);
	});
	/* 'window:ready': a window whose code loaded later knows its location only now */
	for (const name of ['window:focus', 'window:change', 'window:ready', 'window:close', 'window:minimize']) {
		on(name, () => { if (!quiet) sync(); });
	}
	addEventListener('popstate', onPop);
	return Object.freeze({ linkFor, hashFor, hashOf, open: openHash, start, parse: parseHash });
}
