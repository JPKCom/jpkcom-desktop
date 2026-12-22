/* JPKCom Desktop — tests: the notice of a start that does not get through (src/boot/theme.js) — © Jean Pierre Kolb — MIT License

   theme.js is a classic script for <head>. It runs here in a node:vm context with the few pieces of a page
   it touches: elements that only remember what they were given, an event target as window, timers that run
   when the test says so. How it looks and what a real browser reports is checked in the browser. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/* import() of main.js becomes a call the test answers: a vm context has no module loader */
const SOURCE = readFileSync(resolve(PROJECT, 'src/boot/theme.js'), 'utf8').replaceAll(/\bimport\(/g, 'importModule(');

const MAIN = 'https://example.org/desk/src/boot/main.js';

class El {
	constructor(tag) {
		Object.assign(this, { tag, className: '', textContent: '', lang: '', dataset: {}, attributes: {}, children: [], parent: null, listeners: {} });
		this.style = { setProperty() {} };
	}
	setAttribute(k, v) { this.attributes[k] = v; }
	addEventListener(type, fn) { this.listeners[type] = fn; }
	append(...els) { for (const el of els) { el.parent = this; this.children.push(el); } }
	prepend(el) { el.parent = this; this.children.unshift(el); }
	remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); }
}
class ScriptEl extends El {}

/** main: what import() of main.js gives once the page has loaded — null: it ran; an Error: it could not run.
    css: what the browser makes of a rule nested under an element name, and whether it knows :has() */
function page({ config, languages = ['en-GB'], search = '', stored = {}, main = null, css = { nested: [{}], has: true } } = {}) {
	const win = new EventTarget();
	const timers = new Map();
	let id = 0;
	const state = { reloads: 0, arrival: () => {}, observing: false, imported: [] };
	const root = new El('html');
	const body = new El('body');
	const box = {
		document: { documentElement: root, body, createElement: tag => new El(tag),
			querySelector: s => (s.includes('main.js') ? Object.assign(new ScriptEl('script'), { src: MAIN, type: 'module' }) : null) },
		DESKTOP_CONFIG: config, HTMLScriptElement: ScriptEl, URLSearchParams,
		navigator: { languages }, location: { search, reload: () => state.reloads++ },
		localStorage: { getItem: k => stored[k] ?? null }, sessionStorage: { getItem: () => null },
		matchMedia: () => ({ matches: false }),
		CSSStyleSheet: class {
			replaceSync() { this.cssRules = [{ cssRules: css.nested }]; }
		},
		CSS: { supports: () => css.has },
		addEventListener: win.addEventListener.bind(win),
		/* Node.js 24 reads only the object form of the option here; browsers take the boolean as well */
		removeEventListener: (type, fn, capture) => win.removeEventListener(type, fn, { capture: capture === true }),
		importModule: async src => {
			state.imported.push(src);
			if (main) throw main;
			return {};
		},
		setTimeout: (fn, ms, ...args) => { timers.set(++id, { fn: () => fn(...args), ms }); return id; },
		clearTimeout: t => timers.delete(t),
		PerformanceObserver: class {
			constructor(fn) { state.arrival = fn; }
			observe() { state.observing = true; }
			disconnect() { state.observing = false; }
		}
	};
	box.window = box;
	vm.runInNewContext(SOURCE, box, { filename: 'theme.js' });
	const fire = (type, props = {}) => {
		const e = new Event(type);
		for (const [k, value] of Object.entries(props)) Object.defineProperty(e, k, { value });
		win.dispatchEvent(e);
	};
	return {
		root, state, fire,
		/** The page has loaded; resolves once theme.js knows whether main.js ran */
		load: async () => {
			fire('load');
			await new Promise(done => setImmediate(done));
		},
		report: detail => fire('desk-start', { detail }),
		scriptError: (src, type = 'module') => fire('error', { target: Object.assign(new ScriptEl('script'), { src, type }) }),
		/** Runs every timer that waits at most ms (the oldest first) */
		pass: ms => { for (const [t, { fn, ms: at }] of [...timers]) if (at <= ms && timers.delete(t)) fn(); },
		get notice() { return body.children.find(c => c.className === 'boot-notice') ?? null; },
		get text() { return this.notice?.children.map(c => c.textContent).join(' ') ?? ''; }
	};
}
test('boot notice: main.js cannot be loaded — the cover goes, a notice with a reload button comes', async () => {
	const p = page();
	assert.equal(p.root.dataset.boot, 'pending');
	p.scriptError('https://example.org/desk/site/config.js', '');
	assert.equal(p.notice, null, 'another script is no reason');
	p.scriptError(MAIN);
	assert.equal(p.root.dataset.boot, undefined);
	assert.equal(p.notice.attributes.role, 'alert');
	assert.match(p.text, /could not start/);
	assert.equal(p.state.observing, false);
	const button = p.notice.children.at(-1);
	assert.equal(button.tag, 'button');
	button.listeners.click();
	assert.equal(p.state.reloads, 1);
	const shown = p.notice;
	await p.load();
	p.pass(1000);
	assert.equal(p.notice, shown, 'said once');
	assert.deepEqual(p.state.imported, [], 'and not asked for again');
});

test('boot notice: the page has loaded and main.js has not run (a script error); a reported failure', async () => {
	let p = page({ main: new SyntaxError('no such export') });
	await p.load();
	assert.deepEqual(p.state.imported, [MAIN], 'the module the page has: no second start');
	assert.match(p.text, /could not start/);
	p = page();
	p.report('running');
	await p.load();
	p.pass(1000);
	assert.equal(p.notice, null, 'it runs: the start may take its time');
	p.report('failed');
	assert.match(p.text, /could not start/);
});

test('boot notice: a main.js that does not report (another release, while an update is under way) ran — no notice, now or later', async () => {
	const p = page();
	await p.load();
	p.pass(Infinity);
	assert.equal(p.notice, null);
	assert.equal(p.state.observing, false, 'nobody will say "ready": the wait for "still loading" ends');
	const late = page();
	late.pass(30000);
	assert.match(late.text, /still loading/);
	await late.load();
	assert.equal(late.notice, null, 'it has loaded after all');
});

test('boot notice: nothing arrives for a while — "still loading"; files that arrive, or the start, take it away', () => {
	const p = page();
	p.pass(29000);
	assert.equal(p.notice, null);
	p.pass(30000);
	assert.equal(p.notice.attributes.role, 'status');
	assert.match(p.text, /still loading/);
	assert.equal(p.root.dataset.boot, 'pending', 'the start goes on: the cover stays for the boot screen');
	p.state.arrival();
	assert.equal(p.notice, null, 'it moves on');
	p.pass(30000);
	assert.ok(p.notice, 'and stops again');
	p.report('running');
	p.report('ready');
	assert.equal(p.notice, null);
	assert.equal(p.state.observing, false);
	p.pass(Infinity);
	p.scriptError(MAIN);
	assert.equal(p.notice, null, 'started: nothing comes any more');
});

test('boot notice: the language is the one the desktop would start in, English where it has no text', () => {
	const langOf = opts => {
		const p = page(opts);
		p.report('failed');
		return p.notice.lang;
	};
	assert.equal(langOf({ languages: ['de-AT', 'en'] }), 'de');
	assert.equal(langOf({ languages: ['fr', 'de'] }), 'de', 'the first one the site offers');
	assert.equal(langOf({ languages: ['fr'] }), 'en');
	assert.equal(langOf({ languages: ['en'], search: '?lang=de' }), 'de');
	assert.equal(langOf({ languages: ['en'], stored: { 'jpkdesk-lang': 'de' } }), 'de');
	assert.equal(langOf({ languages: ['en'], stored: { 'acme-lang': 'de' }, config: { namespace: 'acme' } }), 'de');
	assert.equal(langOf({ languages: ['de'], config: { languages: ['en'], defaultLang: 'en' } }), 'en', 'German is not offered');
	assert.equal(langOf({ languages: ['fr', 'de'], config: { languages: ['fr', 'de'] } }), 'en', 'a French desktop: no text here');
	assert.equal(langOf({ languages: ['fr'], config: { defaultLang: 'de' } }), 'de');
	assert.equal(langOf({ languages: ['de'], config: { languages: 7, namespace: null } }), 'de');
});

test('boot notice: a browser too old for the style sheets is told so once the desktop runs — the visitor may go on', async () => {
	const START = p => { p.report('running'); p.report('ready'); };
	for (const css of [{ nested: undefined, has: false }, { nested: [], has: true }, { nested: [{}], has: false }]) {
		const p = page({ css });
		assert.equal(p.notice, null, 'not before the desktop is there');
		START(p);
		assert.match(p.text, /too old for this desktop.*Continue anyway/);
		assert.equal(p.notice.attributes.role, 'status');
		p.notice.children.at(-1).listeners.click();
		assert.equal(p.notice, null);
		assert.equal(p.state.reloads, 0);
		await p.load();
		assert.equal(p.notice, null, 'said once');
	}
	const p = page();
	START(p);
	assert.equal(p.notice, null, 'a browser that knows both');
});

test('boot notice: a browser too old to start at all is told to update, not to check the connection', async () => {
	const p = page({ css: { nested: undefined, has: false }, main: new SyntaxError('unexpected token'), languages: ['de'] });
	await p.load();
	assert.match(p.text, /konnte nicht starten.*Browser ist zu alt.*Neu laden/);
	assert.doesNotMatch(p.text, /Verbindung/);
	assert.equal(p.notice.attributes.role, 'alert');
});
