/* JPKCom Desktop — tests: editor files (encoding, line endings) and the draft shared by several browser tabs — © Jean Pierre Kolb — MIT License */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	cleanDoc, cleanDraft, decodeFile, encodeFile, eolOf, isEdited, markOf, mergeTabs, nextRev, packDocs, unstored, MAX_UNCHANGED
} from '../src/apps/editor/model.js';

const utf8 = s => new TextEncoder().encode(s);
/* What a textarea makes of a text: every line ends with LF */
const inField = s => s.replace(/\r\n?/g, '\n');
const roundTrip = bytes => {
	const doc = decodeFile(bytes);
	return encodeFile(inField(doc.text), doc);
};

/* ---------- Files ---------- */

test('editor: a file that is not UTF-8 is read as Windows-1252 and saved as UTF-8', () => {
	const bytes = Uint8Array.of(0x47, 0x72, 0xfc, 0xdf, 0x65, 0x20, 0x80);
	const doc = decodeFile(bytes);
	assert.equal(doc.text, 'Grüße €');
	assert.equal(doc.enc, 'windows-1252');
	assert.deepEqual(encodeFile(doc.text, doc), utf8('Grüße €'));
	const plain = decodeFile(utf8('Grüße'));
	assert.deepEqual([plain.text, plain.enc, plain.bom, plain.eol], ['Grüße', undefined, undefined, undefined]);
	assert.equal(decodeFile(new Uint8Array()).text, '');
});

test('editor: line endings and byte order marks come back as they were', () => {
	for (const bytes of [
		utf8('a;b\r\n1;2\r\n'), utf8('\ufeffa;b\r\n1;2\r\n'), utf8('\ufeffä\n'), utf8('a\nb'), utf8('a\rb\r'), utf8('no line end'), utf8('\ufeff'),
		Uint8Array.of(0xff, 0xfe, 0x47, 0, 0xfc, 0, 0x0d, 0, 0x0a, 0), Uint8Array.of(0xfe, 0xff, 0, 0x47, 0x20, 0xac, 0, 0x0a),
		Uint8Array.of(0xff, 0xfe, 0x3d, 0xd8, 0x00, 0xde)
	]) assert.deepEqual(roundTrip(bytes), bytes, String(bytes));
	assert.equal(decodeFile(utf8('\ufeffx')).text, 'x', 'the mark is not part of the text');
	assert.equal(decodeFile(Uint8Array.of(0xfe, 0xff, 0, 0x47)).enc, 'utf-16be');
});

test('editor: binary data and broken UTF-16 are no text', () => {
	assert.equal(decodeFile(Uint8Array.of(0x89, 0x50, 0, 0xff)), null);
	assert.equal(decodeFile(utf8('a\u0000b')), null);
	assert.equal(decodeFile(Uint8Array.of(0xff, 0xfe, 0x41)), null, 'half a character');
	assert.equal(decodeFile(Uint8Array.of(0xff, 0xfe, 0, 0, 0x41, 0, 0, 0)), null, 'UTF-32');
});

test('editor: the line ending of most lines counts', () => {
	assert.equal(eolOf('a\r\nb\r\nc\n'), 'crlf');
	assert.equal(eolOf('a\nb\nc\r\n'), undefined);
	assert.equal(eolOf('a\rb'), 'cr');
	assert.equal(eolOf('a\r\nb\n'), undefined);
	assert.equal(eolOf(''), undefined);
});

/* ---------- The stored document ---------- */

test('editor: cleanDoc keeps valid extra fields and drops the rest', () => {
	const base = { id: 'a', text: 'x', name: 'a.txt', dirty: false, pos: 0 };
	assert.deepEqual(cleanDoc({ ...base, rev: 5, eol: 'crlf', bom: true }), { ...base, rev: 5, eol: 'crlf', bom: true });
	assert.deepEqual(cleanDoc({ ...base, enc: 'windows-1252' }), { ...base, enc: 'windows-1252' });
	assert.deepEqual(cleanDoc({ ...base, rev: -1, eol: 'constructor', bom: 'yes', enc: 'toString', missing: true }), base);
	assert.deepEqual(cleanDoc({ ...base, rev: Infinity }), base);
	const gone = { ...base, text: '', missing: true };
	assert.deepEqual(cleanDoc(gone), gone);
	assert.equal(cleanDoc({ ...gone, dirty: true }).missing, undefined);
	assert.equal(cleanDoc({ ...gone, name: null }).missing, undefined);
});

test('editor: beyond the tab limit only unsaved documents stay', () => {
	const tabs = Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, text: 'x', dirty: i === 5 }));
	assert.deepEqual(cleanDraft({ tabs }, { maxTabs: 3 }).tabs.map(d => d.id), ['t0', 't1', 't2', 't5']);
});

test('editor: the draft leaves the text of large unchanged files out, never that of changed ones', () => {
	const doc = (id, text, more = {}) => ({ id, text, name: `${id}.txt`, dirty: false, pos: 0, rev: 1, ...more });
	const big = 'x'.repeat(MAX_UNCHANGED);
	const out = packDocs([doc('big', big), doc('small', 'abc', { eol: 'crlf', bom: true }), doc('mine', big, { dirty: true }), doc('free', big, { name: null })]);
	assert.deepEqual(out.map(d => [d.id, d.text.length, d.missing]), [
		['big', 0, true], ['small', 3, undefined], ['mine', big.length, undefined], ['free', big.length, undefined]
	]);
	assert.deepEqual(out[1], doc('small', 'abc', { eol: 'crlf', bom: true }));
	/* Several files share the room */
	const half = 'x'.repeat(MAX_UNCHANGED / 2);
	assert.equal(packDocs([doc('a', half), doc('b', half), doc('c', half)]).filter(d => d.missing).length, 1);
	assert.deepEqual(packDocs([doc('a', 'abc'), doc('b', 'abc', { dirty: true })], 0).map(d => d.missing), [true, undefined]);
	/* What is missing stays marked, and reads back that way */
	const again = packDocs([doc('a', '', { missing: true })]);
	assert.equal(cleanDraft({ tabs: JSON.parse(JSON.stringify(again)) }).tabs[0].missing, true);
});

test('editor: only changed documents the draft does not hold would be lost', () => {
	const list = [{ dirty: true, rev: 2, base: 1 }, { dirty: true, rev: 2, base: 2 }, { dirty: false, rev: 2, base: 1 }];
	assert.deepEqual(unstored(list), [list[0]]);
});

/* ---------- Several browser tabs ---------- */

/* Two windows over one stored draft, as window.js uses the model */
const doc = (id, text, rev, more = {}) => ({ id, text, name: null, dirty: true, pos: 0, ...(rev && { rev }), ...more });
const held = d => ({ ...d, rev: markOf(d), base: markOf(d) });
const edit = (tab, text) => Object.assign(tab, { text, rev: nextRev(tab.rev) });
const texts = plan => plan.map(e => (e.doc ?? e.tab).text);

test('editor: revisions always grow', () => {
	assert.ok(nextRev() >= Date.now() - 1000);
	const far = Date.now() + 1e6;
	assert.equal(nextRev(far), far + 1);
	assert.ok(nextRev(-5) > 0);
	assert.equal(isEdited({}), false);
	assert.equal(isEdited({ rev: 1 }), true);
	assert.equal(markOf(doc('a', 'x')), markOf(doc('b', 'x')));
	assert.notEqual(markOf(doc('a', 'x')), markOf(doc('a', 'y')));
	assert.ok(markOf(doc('a', 'x')) < 0);
});

test('editor: an untouched window takes over what another browser tab stored', () => {
	const own = [held(doc('a', 'start', 10)), held(doc('b', 'gone elsewhere', 11))];
	const plan = mergeTabs(own, [doc('n', 'new', 13), doc('a', 'start plus an hour', 12), doc('m', 'also new', 14)]);
	assert.deepEqual(texts(plan), ['new', 'start plus an hour', 'also new']);
	assert.equal(plan[1].tab, own[0]);
	assert.equal(mergeTabs(own, [])[0], undefined, 'everything closed or reset elsewhere');
});

test('editor: own changes stay, also next to foreign ones', () => {
	const a = held(doc('a', 'one', 10));
	const b = held(doc('b', 'two', 10));
	edit(a, 'one, edited here');
	const plan = mergeTabs([a, b, { ...doc('c', 'never stored'), rev: 5 }], [doc('a', 'one', 10), doc('b', 'two, edited there', 20)]);
	assert.deepEqual(plan.map(e => [e.tab?.id, e.doc?.text]), [['a', undefined], ['b', 'two, edited there'], ['c', undefined]]);
	/* Closed there, edited here: the text is kept */
	assert.deepEqual(texts(mergeTabs([a], [])), ['one, edited here']);
});

test('editor: the same document changed in both — both versions stay', () => {
	const a = edit(held(doc('a', 'x', 10)), 'x here');
	const plan = mergeTabs([a], [doc('a', 'x there', 20)]);
	assert.deepEqual(texts(plan), ['x there', 'x here']);
	assert.equal(plan[0].tab, undefined);
	assert.equal(plan[1].tab, a);
	assert.ok(plan[1].id && plan[1].id !== 'a');
	/* The same text on both sides is no conflict */
	assert.equal(mergeTabs([edit(held(doc('a', 'x', 10)), 'same')], [doc('a', 'same', 20)]).length, 1);
});

test('editor: an older stored state never replaces a newer one', () => {
	const a = held(doc('a', 'newer', 20));
	assert.deepEqual(mergeTabs([a], [doc('a', 'older', 10)]), [{ tab: a, again: true }]);
});

test('editor: a document closed here stays closed unless it changed elsewhere meanwhile', () => {
	const closed = new Map([['a', 10]]);
	assert.deepEqual(texts(mergeTabs([held(doc('b', 'b', 11))], [doc('a', 'a', 10), doc('b', 'b', 11)], closed)), ['b']);
	assert.deepEqual(texts(mergeTabs([held(doc('b', 'b', 11))], [doc('a', 'a, edited', 12), doc('b', 'b', 11)], closed)), ['a, edited', 'b']);
});

test('editor: drafts written by a version without revisions', () => {
	/* Read, edited here, the stored one still the same: no conflict */
	const a = held(cleanDoc({ id: 'a', text: 'old' }));
	assert.equal(mergeTabs([edit({ ...a }, 'old, edited')], [cleanDoc({ id: 'a', text: 'old' })]).length, 1);
	/* Written on there: taken over, although it has no revision */
	const b = held(doc('b', 'known', 20, { eol: 'crlf' }));
	assert.equal(mergeTabs([b], [doc('b', 'typed there')])[0].doc.text, 'typed there');
	/* Only rewritten there: the line endings known here stay */
	assert.equal(mergeTabs([b], [doc('b', 'known')])[0].doc.eol, 'crlf');
});

test('editor: a version that does not know "missing" cannot empty a document', () => {
	/* What such a version makes of a document stored without its text */
	const blank = cleanDoc({ id: 'a', text: '', name: 'big.txt', dirty: false, pos: 0 });
	assert.equal(blank.missing, true, 'no text, but not known to be empty');
	const file = { name: 'big.txt', dirty: false };
	assert.equal(cleanDoc({ id: 'a', text: '', ...file, rev: 5 }).missing, undefined, 'a file that is empty');
	assert.equal(cleanDoc({ id: 'a', text: '' }).missing, undefined, 'an empty, unnamed document');

	const own = [
		held(doc('a', 'the whole file', 20, file)), held(doc('a', '', 20, { ...file, missing: true })), held(doc('a', '', 20, file)),
		edit(held(doc('a', 'the whole file', 20, file)), 'edited here')
	];
	for (const tab of own) assert.deepEqual(mergeTabs([tab], [blank]), [{ tab, again: true }], tab.text);
	/* Another file under that id, and a text typed there, are changes like any other */
	assert.equal(mergeTabs([own[0]], [{ ...blank, name: 'other.txt' }])[0].doc.name, 'other.txt');
	assert.equal(mergeTabs([own[0]], [doc('a', 'typed there', 0, { name: 'big.txt' })])[0].doc.text, 'typed there');
	/* Left out by this version: the revision says which state it was */
	assert.equal(mergeTabs([own[0]], [doc('a', '', 30, { ...file, missing: true })])[0].doc.missing, true);
});
