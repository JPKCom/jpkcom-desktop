/* JPKCom Desktop — tests: vault (key derivation, sealed format v1/v2, content check, config, module service) — © Jean Pierre Kolb — MIT License */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	derive, seal, open, header, readHeader, sameParams, normUser, effectiveSalt, fileName, isFileId,
	clean, cleanText, cleanConfig, toCollectionItems, collectionDef, takenIds,
	MAGIC, DEFAULT_SALT, DEFAULT_ITERATIONS, DEFAULT_ICON, MAX_ITEMS
} from '../src/modules/vault/vault-core.js';
import { createRegistry } from '../src/core/registry.js';
import vault from '../src/modules/vault/index.js';

const FAST = { salt: 'test-salt', iterations: 10000 };   // the lowest config.vault.iterations accepts
const enc = new TextEncoder();

/* Node's own BroadcastChannel would keep the test process alive; this one has the same rule:
   every channel of the name hears a message, except the one that posted it */
const channels = [];
globalThis.BroadcastChannel = class {
	constructor(name) {
		this.name = name;
		channels.push(this);
	}
	postMessage(data) {
		for (const c of channels) if (c !== this && c.name === this.name) c.onmessage?.({ data });
	}
};

test('normUser: case, spaces and Unicode form of the user name do not matter', () => {
	assert.equal(normUser('  Ärger '), 'ärger');
	assert.equal(normUser('Ärger'), 'ärger');
	assert.equal(normUser(null), '');
	assert.equal(effectiveSalt(''), DEFAULT_SALT);
	assert.equal(effectiveSalt('x'), 'x');
	assert.equal(fileName('ab'), 'ab.bin');
	assert.ok(isFileId('0123456789abcdef0123456789abcdef'));
	assert.ok(!isFileId('../x'));
});

test('derive: same credentials → same file; any change → another file', async () => {
	const a = await derive('Tester ', 'secret', FAST);
	const b = await derive('tester', 'secret', FAST);
	assert.ok(isFileId(a.file));
	assert.equal(a.file, b.file);
	assert.equal(a.user, 'tester');
	assert.equal(a.key.extractable, false);
	assert.deepEqual(a.key.usages, ['decrypt']);
	assert.notEqual((await derive('tester', 'Secret', FAST)).file, a.file);
	assert.notEqual((await derive('tester', 'secret', { ...FAST, salt: 'other' })).file, a.file);
	assert.notEqual((await derive('tester', 'secret', { ...FAST, iterations: 1001 })).file, a.file);
	/* "ab" + "c" ≠ "a" + "bc" */
	assert.notEqual((await derive('ab', 'c', FAST)).file, (await derive('a', 'bc', FAST)).file);
});

test('derive: the original scheme (PBKDF2-SHA-256 over JSON [user, pass], bits 256–383 = file name)', async () => {
	const { file } = await derive('User', 'pässword', { salt: '', iterations: 2000 });
	const bits = pbkdf2Sync(Buffer.from(JSON.stringify(['user', 'pässword'])), Buffer.from(DEFAULT_SALT), 2000, 64, 'sha256');
	assert.equal(file, bits.subarray(32, 48).toString('hex'));
});

test('seal/open: round trip with the parameters in an authenticated header (version 2)', async () => {
	const { key } = await derive('u', 'p', { ...FAST, usages: ['encrypt', 'decrypt'] });
	const value = { groups: [{ id: 'g', name: { en: 'G', de: 'G' } }], items: [] };
	const sealed = await seal(key, value, FAST);
	assert.deepEqual([...sealed.subarray(0, 4)], MAGIC);
	assert.equal(sealed[4], 2);
	const head = readHeader(sealed);
	assert.equal(head.version, 2);
	assert.equal(head.iterations, 10000);
	assert.equal(head.salt, 'test-salt');
	assert.equal(head.size, header(FAST).length);
	assert.ok(sameParams(head, FAST));
	assert.ok(!sameParams(head, { ...FAST, iterations: 2000 }));
	assert.deepEqual(await open(key, sealed), value);
	assert.deepEqual(await open(key, sealed.buffer), value);
	assert.deepEqual(await open(key, sealed, FAST), value);
	await assert.rejects(open(key, sealed, { salt: 'other', iterations: 10000 }), /other parameters/);
	/* two seals of the same value differ (random IV) */
	assert.notDeepEqual(await seal(key, value, FAST), sealed);
});

test('open: a changed byte anywhere, a wrong key or a foreign file throws', async () => {
	const { key } = await derive('u', 'p', { ...FAST, usages: ['encrypt', 'decrypt'] });
	const sealed = await seal(key, { a: 1 }, FAST);
	for (const at of [6, 12, sealed.length - 1, header(FAST).length + 2]) {
		const bad = sealed.slice();
		bad[at] ^= 1;
		await assert.rejects(open(key, bad));
	}
	const other = (await derive('u', 'q', FAST)).key;
	await assert.rejects(open(other, sealed));
	await assert.rejects(open(key, enc.encode('<!doctype html><html>…</html>')), /unknown format/);
	await assert.rejects(open(key, new Uint8Array(3)), /unknown format/);
	assert.equal(readHeader(new Uint8Array([0x4a, 0x50, 0x4b, 0x56, 9, 0, 0])), null);
	assert.throws(() => header({ salt: 'x'.repeat(300) }), /at most/);
});

test('open: version 1 files of the original desktop are still read', async () => {
	const { key } = await derive('u', 'p', { salt: '', iterations: 1000, usages: ['encrypt', 'decrypt'] });
	const head = new Uint8Array([...MAGIC, 1]);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: head }, key, enc.encode('{"links":[]}')));
	const file = new Uint8Array([...head, ...iv, ...body]);
	const h = readHeader(file);
	assert.equal(h.version, 1);
	assert.equal(h.salt, DEFAULT_SALT);
	assert.equal(h.iterations, DEFAULT_ITERATIONS);
	assert.deepEqual(await open(key, file), { links: [] });
	assert.deepEqual(await open(key, file, { salt: '', iterations: DEFAULT_ITERATIONS }), { links: [] });
});

test('cleanText: strings and language maps of any size', () => {
	assert.equal(cleanText(' Work '), 'Work');
	assert.deepEqual(cleanText({ en: 'Work', de: ' Arbeit ', fr: '', 'zh-Hant': '工作', 'bad key': 'x', pl: 3 }), { en: 'Work', de: 'Arbeit', 'zh-Hant': '工作' });
	assert.equal(cleanText({ en: '' }), null);
	assert.equal(cleanText(''), null);
	assert.equal(cleanText('x'.repeat(61), 60), null);
	assert.equal(cleanText(['a']), null);
});

const DATA = {
	groups: [
		{ id: 'work', name: { en: 'Work', de: 'Arbeit' }, icon: 'ti-briefcase', tint: 'blue', desc: 'Job' },
		{ id: 'lab', name: 'Lab', tint: ['#ff0000', '#00ff00'] },
		{ id: 'empty', name: 'Empty' }
	],
	items: [
		{ slug: 'wiki', group: 'work', name: 'Wiki', url: 'https://wiki.example.org', desc: { en: 'Our wiki' }, icon: 'ti-book' },
		{ slug: 'nas', group: 'lab', name: 'NAS', url: 'http://192.168.1.10:5000/', desc: '' }
	]
};

test('clean: a valid vault passes; empty groups leave; icons fall back item → group → default', () => {
	const r = clean(DATA, { icons: id => id.startsWith('ti-'), tints: n => n === 'blue' });
	assert.deepEqual(r.problems, []);
	assert.deepEqual(r.groups.map(g => g.id), ['work', 'lab']);
	assert.equal(r.groups[0].desc, 'Job');
	assert.equal(r.groups[1].icon, DEFAULT_ICON);
	assert.deepEqual(r.groups[1].tint, ['#ff0000', '#00ff00']);
	assert.equal(r.items[0].url, 'https://wiki.example.org/');
	assert.equal(r.items[0].icon, 'ti-book');
	assert.equal(r.items[1].icon, DEFAULT_ICON);
	assert.equal(r.items[1].url, 'http://192.168.1.10:5000/');
	assert.ok(!('desc' in r.items[1]));
});

test('clean: every finding is a problem; unusable entries are dropped', () => {
	const r = clean({
		groups: [{ id: 'g', name: 'G', icon: 'fa-x', tint: 'mauve' }, { id: 'g', name: 'Twice' }, { id: 'Bad', name: 'x' }, { id: 'taken', name: 'T' }],
		items: [
			{ slug: 'a', group: 'g', name: 'A', url: 'https://user:pw@example.org/' },
			{ slug: 'b', group: 'g', name: 'B', url: 'javascript:alert(1)' },
			{ slug: 'c', group: 'nope', name: 'C', url: 'https://c.example/' },
			{ slug: 'used', group: 'g', name: 'U', url: 'https://u.example/' },
			{ slug: 'ok', group: 'g', name: 'Ok', url: 'https://ok.example/', icon: 'fa-y', desc: 5 },
			{ slug: 'ok', group: 'g', name: 'Again', url: 'https://ok.example/' },
			{ slug: 'x y', group: 'g', name: 'X', url: 'https://x.example/' }
		]
	}, { taken: { groups: new Set(['taken']), slugs: new Set(['used']) }, icons: id => id.startsWith('ti-'), tints: n => n === 'blue' });
	assert.deepEqual(r.groups.map(g => [g.id, g.icon, g.tint]), [['g', DEFAULT_ICON, 'slate']]);
	assert.deepEqual(r.items.map(x => [x.slug, x.icon]), [['ok', DEFAULT_ICON]]);
	const text = r.problems.join('\n');
	for (const part of ['icon "fa-x"', 'unknown tint "mauve"', 'id "g" is already taken', 'groups[2]: needs id', 'id "taken" is already taken',
		'without credentials', 'group must be one', 'items[3] (used): slug is already taken', 'icon "fa-y"', 'desc is not a text',
		'items[5] (ok): slug is already taken', 'items[6] (x y): needs slug']) {
		assert.ok(text.includes(part), `missing problem: ${part}\n${text}`);
	}
});

test('clean: the original format (linkCategories / links / cat) is read; limits', () => {
	const r = clean({
		linkCategories: [{ id: 'dev', name: { de: 'Entwicklung', en: 'Development' }, icon: 'fad-code', tint: 'teal' }],
		links: [{ slug: 'gh', cat: 'dev', name: 'Hub', url: 'https://hub.example/', desc: '' }]
	}, { icons: id => id.startsWith('ti-'), tints: () => true });
	assert.deepEqual(r.groups.map(g => [g.id, g.icon]), [['dev', DEFAULT_ICON]]);
	assert.deepEqual(r.items.map(x => [x.slug, x.group]), [['gh', 'dev']]);
	assert.ok(r.problems.some(p => p.startsWith('linkCategories[0]: icon')));
	assert.deepEqual(clean(null).problems, ['groups: none usable']);
	const many = clean({ groups: [{ id: 'g', name: 'G' }], items: Array.from({ length: MAX_ITEMS + 5 }, (_, i) => ({ slug: `s${i}`, group: 'g', name: 'N', url: 'https://e.example/' })) });
	assert.equal(many.items.length, MAX_ITEMS);
	assert.ok(many.problems.some(p => p.includes('at most')));
});

test('cleanConfig: salt, iterations and the folder are checked', () => {
	const warns = [];
	const c = cleanConfig({ salt: 42, iterations: 5, dir: '../x/', collection: 'Bad Id', maxBytes: -1 }, m => warns.push(m));
	assert.deepEqual(c, { salt: '', iterations: DEFAULT_ITERATIONS, dir: 'site/vault/', collection: 'bookmarks', maxBytes: 1048576 });
	assert.equal(warns.length, 5);
	const low = [];
	assert.equal(cleanConfig({ salt: 's', iterations: 200000, dir: '/data/' }, m => low.push(m)).iterations, 200000);
	assert.ok(low[0].includes('below the recommended'));
	assert.deepEqual(cleanConfig(undefined).dir, 'site/vault/');
	assert.equal(cleanConfig({ salt: 'ä'.repeat(128) }).salt, '');   // 256 bytes
});

test('collection items: they join a collection first and leave with removeSource', () => {
	const reg = createRegistry({ warn: () => {} });
	reg.addCollection({ id: 'bookmarks', prefix: 'link', name: 'Bookmarks', groups: [{ id: 'pub', name: 'Public' }],
		items: [{ slug: 'site', group: 'pub', name: 'Site', url: 'https://site.example/' }] });
	const taken = takenIds(reg.collection('bookmarks'), reg.list({ hidden: true, unavailable: true }));
	assert.deepEqual([...taken.groups], ['pub']);
	assert.deepEqual([...taken.slugs], ['site']);
	const { groups, items } = clean({ groups: [{ id: 'mine', name: 'Mine' }, { id: 'pub', name: 'Twice' }],
		items: [{ slug: 'wiki', group: 'mine', name: 'Wiki', url: 'https://wiki.example/' }, { slug: 'site', group: 'mine', name: 'Clash', url: 'https://x.example/' }] }, { taken });
	const list = toCollectionItems(items);
	assert.equal(list[0].kind, 'link');
	assert.equal(list[0].nodock, true);
	reg.extendCollection('bookmarks', { groups, items: list, prepend: true }, { source: 'vault' });
	assert.deepEqual(reg.collection('bookmarks').groups.map(g => g.id), ['mine', 'pub']);
	assert.deepEqual(reg.items('bookmarks').map(a => a.id), ['link-wiki', 'link-site']);
	assert.equal(reg.get('link-wiki').source, 'vault');
	assert.equal(reg.get('link-wiki').host, 'wiki.example');
	reg.removeSource('vault');
	assert.deepEqual(reg.items('bookmarks').map(a => a.id), ['link-site']);
	assert.deepEqual(reg.collection('bookmarks').groups.map(g => g.id), ['pub']);
	assert.equal(collectionDef('bookmarks', 'B').prefix, 'link');
});

/* ---------- The module with a fake desk (no IndexedDB in Node: keep() → false) ---------- */

function fakeDesk(files) {
	const events = [];
	const services = new Map();
	const ready = [];
	const reg = createRegistry({ L: v => (typeof v === 'string' ? v : v?.en ?? Object.values(v ?? {})[0] ?? ''), warn: () => {} });
	reg.addCollection({ id: 'bookmarks', prefix: 'link', name: 'Bookmarks', allowHttp: true, groups: [{ id: 'pub', name: 'Public' }],
		items: [{ slug: 'site', group: 'pub', name: 'Site', url: 'https://site.example/' }] });
	const NetError = class extends Error {
		constructor(code, status) {
			super(code);
			this.code = code;
			this.status = status;
		}
	};
	const desk = {
		config: { debug: false, vault: FAST, theme: { tints: { blue: [], slate: [] } } },
		apps: reg,
		icons: { has: id => id.startsWith('ti-') },
		store: { key: n => `test-${n}` },
		env: { asset: p => `http://localhost/${p}` },
		modules: { config: () => cleanConfig({ ...FAST, dir: 'site/vault/' }) },
		net: {
			async request(url, opts = {}) {
				if (url.includes('offline')) throw new NetError('network', 0);
				const name = url.split('/').pop();
				if (!files.has(name)) throw new NetError('http', 404);
				/* the body is read inside the request (timeout and size limit cover it) */
				assert.equal(opts.read, 'bytes');
				assert.ok(opts.maxBytes > 0);
				const bytes = files.get(name);
				if (bytes.length > opts.maxBytes) throw new NetError('size', 0);
				return bytes.slice();
			}
		},
		i18n: { fmtNumber: n => String(n), isYes: a => /^(y|yes)$/i.test(String(a).trim()) },
		t: (key, params) => `${key}${params ? ` ${JSON.stringify(params)}` : ''}`,
		L: v => (typeof v === 'string' ? v : v?.en),
		emit: (name, payload) => events.push([name, payload]),
		once: (name, fn) => ready.push(fn),
		provide: (name, impl) => services.set(name, impl)
	};
	return { desk, events, services, reg, ready };
}

test('module: service, unlock/lock through the collection, terminal login/logout', async () => {
	const { key, file } = await derive('Tester', 'right password', { ...FAST, usages: ['encrypt', 'decrypt'] });
	const files = new Map([[fileName(file), await seal(key, DATA, FAST)]]);
	const { desk, events, services, reg, ready } = fakeDesk(files);
	const warn = console.warn;
	console.warn = () => {};
	try {
		vault.setup(desk);
	} finally {
		console.warn = warn;
	}
	const V = services.get('vault');
	assert.ok(V);
	assert.equal(ready.length, 1);
	assert.equal(V.available(), true);
	assert.equal(V.user(), null);
	assert.equal(await V.unlock('tester', 'wrong'), 'denied');
	assert.equal(await V.unlock('Tester', 'right password'), 'ok');
	assert.equal(V.user(), 'tester');
	assert.deepEqual(events.at(-1), ['vault:change', { unlocked: true, user: 'tester' }]);
	assert.deepEqual(reg.collection('bookmarks').groups.map(g => g.id), ['work', 'lab', 'pub']);
	assert.equal(reg.get('link-wiki').source, 'vault');
	assert.deepEqual(V.summary(), [{ id: 'work', name: 'Work', count: 1 }, { id: 'lab', name: 'Lab', count: 1 }]);
	assert.equal(await V.keep(), false);
	await V.lock();
	assert.equal(V.user(), null);
	assert.equal(reg.get('link-wiki'), null);
	assert.deepEqual(reg.items('bookmarks').map(a => a.id), ['link-site']);
	assert.deepEqual(events.at(-1), ['vault:change', { unlocked: false, user: null }]);

	/* terminal: login asks user, password (secret), keep; logout */
	const terminal = vault.terminal;
	assert.equal(terminal.login.hidden, true);
	const out = [];
	const answers = ['Tester', 'right password', 'n'];
	const asked = [];
	const io = {
		say: (text, cls) => out.push(['say', text, cls]),
		err: text => out.push(['err', text]),
		table: rows => out.push(['table', rows]),
		readLine: async (label, opts) => {
			asked.push([label, opts?.secret === true]);
			return answers.shift();
		}
	};
	await terminal.login.run([], io);
	assert.deepEqual(asked, [['vault.user', false], ['vault.pass', true], ['vault.keep', false]]);
	assert.deepEqual(out.map(o => o[0]), ['say', 'say', 'table']);
	assert.equal(out[1][1], 'vault.ok {"user":"tester"}');
	assert.deepEqual(out[2][1], [['  Work', '1'], ['  Lab', '1']]);
	assert.ok(!JSON.stringify(out).includes('right password'));
	out.length = 0;
	await terminal.logout.run([], io);
	assert.deepEqual(out, [['say', 'vault.loggedOut', undefined]]);
	out.length = 0;
	await terminal.logout.run([], io);
	assert.deepEqual(out, [['err', 'vault.notLoggedIn']]);
	/* a cancelled question (null) stops quietly */
	answers.push(null);
	out.length = 0;
	await terminal.login.run([], io);
	assert.deepEqual(out, []);
	/* a wrong password */
	answers.push('tester', 'nope');
	await terminal.login.run([], io);
	assert.deepEqual(out.at(-1), ['err', 'vault.denied']);
	/* arguments are ignored with a hint (the terminal keeps them out of its history) */
	assert.equal(terminal.login.sensitive, true);
	answers.push(null);
	out.length = 0;
	await terminal.login.run(['alice', 'hunter2-secret'], io);
	assert.deepEqual(out, [['say', 'vault.noArgs', 'term-dim']]);
});

test('module: a site without the collection gets one while the vault is unlocked', async () => {
	const { key, file } = await derive('a', 'b', { ...FAST, usages: ['encrypt', 'decrypt'] });
	const files = new Map([[fileName(file), await seal(key, DATA, FAST)]]);
	const { desk, services } = fakeDesk(files);
	const reg = createRegistry({ warn: () => {} });
	desk.apps = reg;
	desk.modules = { config: () => cleanConfig({ ...FAST, collection: 'private' }) };
	const warn = console.warn;
	console.warn = () => {};
	try {
		vault.setup(desk);
	} finally {
		console.warn = warn;
	}
	const V = services.get('vault');
	assert.equal(await V.unlock('a', 'b'), 'ok');
	assert.equal(reg.get('private').kind, 'collection');
	assert.deepEqual(reg.items('private').map(a => a.id).sort(), ['link-wiki'].concat(reg.get('link-nas') ? ['link-nas'] : []).sort());
	await V.lock();
	assert.equal(reg.get('private'), null);
	assert.equal(await V.unlock('a', 'b'), 'ok');
	assert.equal(reg.get('private').kind, 'collection');
	await V.lock();
	/* The core registry removes the vault's own collection on lock; an older one kept it (empty) */
	assert.deepEqual(reg.collections().map(c => c.id), typeof reg.removeCollection === 'function' ? [] : ['private'],
		'removed by removeCollection(), else kept (empty)');
});

test('module: groups and the own Catalog are private; the pins of the dock are not touched', async () => {
	const { key, file } = await derive('a', 'b', { ...FAST, usages: ['encrypt', 'decrypt'] });
	const files = new Map([[fileName(file), await seal(key, DATA, FAST)]]);
	const start = (collection, reg) => {
		const { desk, services, ready } = fakeDesk(files);
		if (reg) desk.apps = reg;
		desk.modules = { config: () => cleanConfig({ ...FAST, collection }) };
		let pins = [collection, 'notes'];
		desk.dock = { isPinned: id => pins.includes(id), unpin: id => { pins = pins.filter(x => x !== id); } };
		const warn = console.warn;
		console.warn = () => {};
		try {
			vault.setup(desk);
		} finally {
			console.warn = warn;
		}
		return { desk, V: services.get('vault'), ready, pins: () => pins };
	};
	/* the vault's own collection: its Catalog app is never stored nor offered to the dock. A pin of that id stays: it may
	   belong to a Catalog of the site that did not load this time (the dock shows none for a nodock app) */
	const about = { apps: [{ id: 'about', kind: 'page', name: 'About', url: 'about.html' }] };
	const registry = (data = about) => {
		const reg = createRegistry({ warn: () => {} });
		if (data) reg.load(data);
		reg.authorLinks([{ id: 'web', label: 'Web', url: 'https://author.example/' }]);
		return reg;
	};
	const own = start('private', registry());
	for (const fn of own.ready) fn();
	assert.deepEqual(own.pins(), ['private', 'notes']);
	assert.equal(await own.V.unlock('a', 'b'), 'ok');
	assert.equal(own.desk.apps.get('private').private, true);
	assert.equal(own.desk.apps.get('private').nodock, true);
	assert.ok(own.desk.apps.collection('private').groups.every(g => g.private === true));
	assert.deepEqual(own.pins(), ['private', 'notes']);
	await own.V.lock();
	/* a collection of the site: its Catalog and its groups stay as they are */
	const site = start('bookmarks');
	for (const fn of site.ready) fn();
	assert.equal(await site.V.unlock('a', 'b'), 'ok');
	assert.deepEqual(site.pins(), ['bookmarks', 'notes']);
	assert.ok(!site.desk.apps.get('bookmarks').private);
	assert.deepEqual(site.desk.apps.collection('bookmarks').groups.map(g => [g.id, g.private]), [['work', true], ['lab', true], ['pub', false]]);
	await site.V.lock();
});

test('module: logging in again keeps the open Catalog window; lock closes it and removes the own collection', async () => {
	const one = await derive('a', 'b', { ...FAST, usages: ['encrypt', 'decrypt'] });
	const two = await derive('c', 'd', { ...FAST, usages: ['encrypt', 'decrypt'] });
	const files = new Map([[fileName(one.file), await seal(one.key, DATA, FAST)], [fileName(two.file), await seal(two.key, DATA, FAST)]]);
	const { desk, services } = fakeDesk(files);
	const reg = createRegistry({ warn: () => {} });
	const removed = [];
	desk.apps = { ...reg, removeCollection: id => removed.push(id) };
	desk.modules = { config: () => cleanConfig({ ...FAST, collection: 'private' }) };
	const open = new Set();
	const closed = [];
	desk.wm = { get: id => (open.has(id) ? { id } : null), close: win => { open.delete(win.id); closed.push(win.id); } };
	const warn = console.warn;
	console.warn = () => {};
	try {
		vault.setup(desk);
	} finally {
		console.warn = warn;
	}
	const V = services.get('vault');
	assert.equal(await V.unlock('a', 'b'), 'ok');
	open.add('private');
	assert.equal(await V.unlock('c', 'd'), 'ok');
	assert.equal(V.user(), 'c');
	assert.deepEqual(closed, [], 'a new login only redraws the window');
	assert.deepEqual(removed, []);
	assert.equal(reg.get('private').kind, 'collection');
	assert.ok(reg.get('link-wiki'));
	await V.lock();
	assert.deepEqual(closed, ['private']);
	assert.deepEqual(removed, ['private']);
	assert.equal(reg.get('private'), null);
});

/* ---------- Settings → Reset: the row only while unlocked or a login is kept ---------- */

/* An IndexedDB stand-in with just what idb() uses: open → db.transaction → objectStore get/put/delete */
function fakeIndexedDB() {
	const data = new Map();
	return {
		data,
		open() {
			const req = {};
			setTimeout(() => {
				req.result = {
					close() {},
					transaction() {
						const tx = {};
						const done = fn => {
							const r = { result: fn() };
							queueMicrotask(() => r.onsuccess?.());
							return r;
						};
						tx.objectStore = () => ({
							get: k => done(() => data.get(k)),
							put: (v, k) => done(() => { data.set(k, v); return k; }),
							delete: k => done(() => { data.delete(k); })
						});
						setTimeout(() => tx.oncomplete?.());
						return tx;
					}
				};
				req.onsuccess();
			});
			return req;
		}
	};
}

test('module: the reset group is visible only while unlocked or a login is kept; storage:groups follows', async () => {
	const { key, file } = await derive('Tester', 'pw', { ...FAST, usages: ['encrypt', 'decrypt'] });
	const files = new Map([[fileName(file), await seal(key, DATA, FAST)]]);
	const { desk, events, services } = fakeDesk(files);
	const idb = fakeIndexedDB();
	const before = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
	globalThis.indexedDB = idb;
	const warn = console.warn;
	console.warn = () => {};
	try {
		vault.setup(desk);
	} finally {
		console.warn = warn;
	}
	try {
		const V = services.get('vault');
		await V.lock();   // a clean start whatever earlier tests left
		const group = vault.resetGroups.find(g => g.id === 'vault');
		assert.equal(typeof group.visible, 'function');
		assert.equal(group.visible(), false, 'a visitor who never logged in sees no row');
		const groupEvents = () => events.filter(e => e[0] === 'storage:groups');

		events.length = 0;
		assert.equal(await V.unlock('Tester', 'pw'), 'ok');
		assert.equal(group.visible(), true);
		assert.deepEqual(events.map(e => e[0]), ['storage:groups', 'vault:change'], 'Settings is told before the vault event');
		assert.deepEqual(groupEvents()[0][1], { id: 'vault' });

		/* kept: stays visible after a lock-free page reload (resume) and while offline */
		assert.equal(await V.keep(), true);
		assert.ok(idb.data.has('login'));
		const record = idb.data.get('login');
		await V.lock();
		assert.equal(idb.data.has('login'), false, 'lock forgets the kept login');
		assert.equal(group.visible(), false);

		idb.data.set('login', record);   // as after a reload with "stay logged in"
		const request = desk.net.request;
		desk.net.request = async () => {
			const e = new Error('network');
			e.code = 'network';
			throw e;
		};
		events.length = 0;
		await V.resume();
		assert.equal(V.unlocked(), false, 'offline: stays locked');
		assert.equal(group.visible(), true, 'a kept login can be forgotten from Settings → Reset');
		assert.equal(groupEvents().length, 1);
		desk.net.request = request;

		await V.resume();
		assert.equal(V.unlocked(), true);
		assert.equal(group.visible(), true);

		/* forget() alone: still unlocked → visible; lock → hidden */
		await V.forget();
		assert.equal(group.visible(), true);
		events.length = 0;
		await V.lock();
		assert.equal(group.visible(), false);
		assert.ok(groupEvents().length >= 1);

		/* a kept login whose file is gone (changed credentials) is forgotten → hidden again */
		idb.data.set('login', { ...record, file: 'f'.repeat(32) });
		await V.resume();
		assert.equal(idb.data.has('login'), false);
		assert.equal(group.visible(), false);

		/* the reset itself: onReset locks and forgets */
		assert.equal(await V.unlock('Tester', 'pw'), 'ok');
		assert.equal(await V.keep(), true);
		await group.onReset();
		assert.equal(V.unlocked(), false);
		assert.equal(idb.data.has('login'), false);
		assert.equal(group.visible(), false);
	} finally {
		if (before) Object.defineProperty(globalThis, 'indexedDB', before);
		else delete globalThis.indexedDB;
	}
});

/* ---------- Several tabs; a kept login that is not open ---------- */

/* Another tab of the desktop: an instance of the module of its own, with a registry of its own */
let tabs = 0;
async function openTab(files, { key = 'test-vault' } = {}) {
	const mod = (await import(`../src/modules/vault/index.js?tab=${++tabs}`)).default;
	const fake = fakeDesk(files);
	fake.desk.store = { key: () => key };
	mod.setup(fake.desk);
	return { ...fake, mod, V: fake.services.get('vault'), channel: channels.at(-1) };
}

/* The terminal's logout: → what it printed */
async function typeLogout(tab) {
	const out = [];
	await tab.mod.terminal.logout.run([], { say: text => out.push(text), err: text => out.push(`! ${text}`) });
	return out;
}

/* The message of a logout elsewhere reaches this tab only */
const tell = tab => tab.channel.onmessage({ data: 'logout' });

const changes = tab => tab.events.filter(e => e[0] === 'vault:change').map(e => e[1].unlocked);
const OFFLINE = async () => { throw Object.assign(new Error('network'), { code: 'network' }); };

async function withStorage(fn) {
	const idb = fakeIndexedDB();
	const before = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
	globalThis.indexedDB = idb;
	try {
		const { key, file } = await derive('Tester', 'pw', { ...FAST, usages: ['encrypt', 'decrypt'] });
		await fn(new Map([[fileName(file), await seal(key, DATA, FAST)]]), idb);
	} finally {
		if (before) Object.defineProperty(globalThis, 'indexedDB', before);
		else delete globalThis.indexedDB;
	}
}

test('module: logging out hides the bookmarks in every tab of the installation', () => withStorage(async (files, idb) => {
	const a = await openTab(files);
	const b = await openTab(files);
	const other = await openTab(files, { key: 'other-vault' });
	assert.equal(await a.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(await a.V.keep(), true);
	await b.V.resume();
	assert.equal(await other.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(b.V.unlocked(), true);
	const visible = tab => tab.mod.resetGroups[0].visible();

	/* forgetting the kept login alone is no logout */
	await a.V.forget();
	assert.equal(b.V.unlocked(), true);

	a.events.length = b.events.length = 0;
	assert.deepEqual(await typeLogout(a), ['vault.loggedOut']);
	assert.equal(b.V.unlocked(), false);
	assert.equal(b.reg.get('link-wiki'), null);
	assert.equal(visible(b), false, 'nothing is kept any more either');
	assert.deepEqual(changes(a), [false]);
	assert.deepEqual(changes(b), [false], 'told once, and nothing comes back');
	assert.equal(other.V.unlocked(), true, 'another installation of the origin is left alone');
	assert.equal(idb.data.size, 0);
}));

test('module: a logout stops a resume under way, here and in the other tabs', () => withStorage(async files => {
	const a = await openTab(files);
	const b = await openTab(files);
	const slow = tab => {
		const { request } = tab.desk.net;
		let go;
		let asked;
		const gate = new Promise(r => { go = r; });
		const fetching = new Promise(r => { asked = r; });
		tab.desk.net.request = async (...args) => {
			asked();
			await gate;
			return request(...args);
		};
		return { go, fetching };
	};
	assert.equal(await a.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(await a.V.keep(), true);
	const far = slow(b);
	const resumed = b.V.resume();
	await far.fetching;
	await a.V.lock();
	far.go();
	await resumed;
	assert.equal(b.V.unlocked(), false);
	assert.equal(b.mod.resetGroups[0].visible(), false);

	assert.equal(await a.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(await a.V.keep(), true);
	const c = await openTab(files);
	const near = slow(c);
	const own = c.V.resume();
	await near.fetching;
	assert.deepEqual(await typeLogout(c), ['vault.loggedOutKept']);
	near.go();
	await own;
	assert.equal(c.V.unlocked(), false);
}));

test('module: a logout right after keep() lets it finish with false, nothing is stored', () => withStorage(async (files, idb) => {
	const a = await openTab(files);
	const b = await openTab(files);
	const within = p => Promise.race([p, new Promise(r => { setTimeout(r, 1000, 'pending').unref(); })]);
	assert.equal(await a.V.unlock('Tester', 'pw'), 'ok');
	const own = a.V.keep();
	const locked = a.V.lock();
	assert.equal(await within(own), false);
	await locked;
	assert.equal(idb.data.size, 0);

	/* the logout of another tab arrives while this one waits for the database */
	assert.equal(await a.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(await b.V.unlock('Tester', 'pw'), 'ok');
	const far = b.V.keep();
	tell(b);
	assert.equal(await within(far), false);
	assert.equal(idb.data.size, 0);
}));

test('module: a login kept while the logout of another tab is on its way goes too, one kept after it stays', () => withStorage(async (files, idb) => {
	const settled = () => new Promise(r => { setTimeout(r, 30); });
	const b = await openTab(files);
	assert.equal(await b.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(await b.V.keep(), true);
	tell(b);
	await settled();
	assert.equal(b.V.unlocked(), false);
	assert.equal(idb.data.size, 0);

	/* logged in again and kept in the first tab before the second one hears of the logout */
	const c = await openTab(files);
	assert.equal(await c.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(await c.V.keep(), true);
	const a = await openTab(files);
	assert.equal(await a.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(await a.V.keep(), true);
	tell(c);
	await settled();
	assert.equal(c.V.unlocked(), false);
	assert.equal(idb.data.size, 1);
	assert.equal(typeof idb.data.get('login').key, 'object');
}));

test('module: logout ends a kept login that is not open (offline start) and says so', () => withStorage(async (files, idb) => {
	const a = await openTab(files);
	assert.equal(await a.V.unlock('Tester', 'pw'), 'ok');
	assert.equal(await a.V.keep(), true);
	const b = await openTab(files);
	b.desk.net.request = OFFLINE;
	await b.V.resume();
	assert.equal(b.V.unlocked(), false);
	assert.deepEqual(await typeLogout(b), ['vault.loggedOutKept']);
	assert.equal(idb.data.size, 0);
	assert.deepEqual(await typeLogout(b), ['! vault.notLoggedIn']);
}));

test('module: without BroadcastChannel a logout works in its own tab', () => withStorage(async files => {
	const { BroadcastChannel } = globalThis;
	try {
		for (const broken of [undefined, class { constructor() { throw new Error('refused'); } }]) {
			globalThis.BroadcastChannel = broken;
			const a = await openTab(files);
			assert.equal(await a.V.unlock('Tester', 'pw'), 'ok');
			await a.V.lock();
			assert.equal(a.V.unlocked(), false);
		}
	} finally {
		globalThis.BroadcastChannel = BroadcastChannel;
	}
}));

/* ---------- tools/seal-vault.mjs and the site icon sets ---------- */

test('seal-vault: vault icons from a site icon set are accepted; a missing set icon refuses sealing', async () => {
	/* a temporary installation: <web>/site/icon-sets/<set>, sealed into <web>/site/vault/ — config.iconSets is read below
	   the web root of --out, so nothing is written into the project; the plain text lives in its own temporary folder */
	const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
	const web = mkdtempSync(join(tmpdir(), 'p07-web-'));
	const plain = mkdtempSync(join(tmpdir(), 'p07-plain-'));
	const name = 'seal-test.json';
	try {
		mkdirSync(join(web, 'site/icon-sets'), { recursive: true });
		writeFileSync(join(web, 'site/icon-sets', name), JSON.stringify({ format: 'jpkcom-desktop-icons/1', icons: {
			'acme-briefcase': { k: 'd', vb: '0 0 512 512', e: ['M0 0h1'], e2: ['M1 1h1'] },
			'acme-book': { k: 'f', e: ['M0 0h1'] } } }));
		const config = join(web, 'config.js');
		writeFileSync(config, `window.DESKTOP_CONFIG = ${JSON.stringify({ iconSets: [`site/icon-sets/${name}`], vault: { salt: 'test-salt', iterations: 10000 } })};`);
		const out = join(web, 'site/vault');
		const run = data => {
			const input = join(plain, 'links.json');
			writeFileSync(input, JSON.stringify(data));
			return spawnSync(process.execPath, [join(ROOT, 'tools/seal-vault.mjs'), '--in', input, '--out', out, '--config', config, '--keep'], {
				cwd: ROOT, encoding: 'utf8', env: { ...process.env, DESKTOP_VAULT_USER: 'tester', DESKTOP_VAULT_PASS: 'a long test password' }
			});
		};
		const group = { id: 'work', name: { en: 'Work', de: 'Arbeit' }, icon: 'acme-briefcase' };
		const item = { slug: 'wiki', group: 'work', name: 'Wiki', url: 'https://wiki.example/', icon: 'acme-book' };
		const ok = run({ groups: [group], items: [item] });
		assert.equal(ok.status, 0, ok.stderr);
		assert.match(ok.stdout, /1 group\(s\), 1 bookmark\(s\)/);
		assert.match(ok.stderr, /site icon sets are read below/);
		assert.equal(readdirSync(out).filter(f => f.endsWith('.bin')).length, 1);
		const bad = run({ groups: [group], items: [{ ...item, icon: 'acme-snake' }] });
		assert.notEqual(bad.status, 0);
		assert.match(bad.stderr, /Not sealed:/);
		assert.match(bad.stderr, /icon 'acme-snake' is not in the site icon set site\/icon-sets\/seal-test\.json — add it there/);
		assert.equal(existsSync(join(ROOT, 'site/icon-sets', name)), false, 'nothing in the project');
	} finally {
		rmSync(web, { recursive: true, force: true });
		rmSync(plain, { recursive: true, force: true });
	}
});
