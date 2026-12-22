/* JPKCom Desktop — Editor app: draft validation and merging, file encodings, find patterns, line counting — © Jean Pierre Kolb — MIT License

   Pure (the tests import it). Storage key 'editor':
     { tabs: [{ id, text, name, dirty, pos, rev?, eol?, bom?, enc?, missing? }],
       current: id | null, wrap, ws }
   rev: when the document last changed (ms); eol: 'crlf' | 'cr' (absent: LF);
   bom: the file began with a UTF-8 byte order mark; enc: an encoding other
   than UTF-8 (ENCODINGS); missing: the text of a large unchanged file was left
   out. Every field after pos is optional — a draft without them is as valid.
   Before tabs, the draft was one document { text, name, dirty, pos, wrap };
   such a value becomes the first tab. */

import { isId, newId } from '../kit.js';

/** Defaults (config.editor overrides them) */
export const DEFAULTS = Object.freeze({ maxTabs: 20, maxFileBytes: 5 * 1024 * 1024, wrap: false, invisibles: true });
/** Matches the search collects at most */
export const MAX_MATCHES = 10000;
/** Matches drawn on the highlight layer */
export const MAX_MARKS = 3000;
/** Invisible-character marks per drawing */
export const MAX_WS_MARKS = 5000;
/** Lines drawn above and below the view on the invisible-character layer */
export const WS_MARGIN = 15;
/** Characters the draft keeps of unchanged files, all tabs together (the files themselves have them) */
export const MAX_UNCHANGED = 1024 * 1024;
/** Encodings read besides UTF-8, with their names (technical terms, the same in every language) */
export const ENCODINGS = Object.freeze({ 'windows-1252': 'Windows-1252', 'utf-16le': 'UTF-16 LE', 'utf-16be': 'UTF-16 BE' });
const EOL = Object.freeze({ crlf: '\r\n', cr: '\r' });

/** Spaces, a tab, other spaces (no-break, en, em …), zero-width and direction marks */
export const WS_RE = /( +)|(\t)|([\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000])|([\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff])/g;
/** Class of a WS_RE match by its group: spaces, tab, other spaces, zero-width */
export const WS_CLASS = Object.freeze([null, 'ed-ws-s', 'ed-ws-t', 'ed-ws-u', 'ed-ws-z']);

/* The latest time a Date can hold: a larger stored value is not one */
const MAX_REV = 8.64e15;

/** One stored document → cleaned (a missing or unsafe id gets a new one), or null */
export function cleanDoc(x) {
	if (!x || typeof x !== 'object' || typeof x.text !== 'string') return null;
	const doc = {
		id: isId(x.id) ? x.id : newId(),
		text: x.text,
		name: typeof x.name === 'string' && x.name && x.name.length <= 255 ? x.name : null,
		dirty: x.dirty === true,
		pos: Number.isInteger(x.pos) && x.pos >= 0 ? Math.min(x.pos, x.text.length) : 0
	};
	if (Number.isInteger(x.rev) && x.rev > 0 && x.rev <= MAX_REV) doc.rev = x.rev;
	if (Object.hasOwn(EOL, x.eol)) doc.eol = x.eol;
	if (Object.hasOwn(ENCODINGS, x.enc)) doc.enc = x.enc;
	else if (x.bom === true) doc.bom = true;
	/* Versions without revisions drop the mark when they write the draft: from them an empty file may be
	   a text that was left out. Opening the file again settles it, taking it for empty would lose it */
	if ((x.missing === true || doc.rev === undefined) && !x.text && doc.name && !doc.dirty) doc.missing = true;
	return doc;
}

/**
 * The stored draft → cleaned { tabs, current, wrap, ws }, or null when it holds
 * no document. opts: { maxTabs, wrap, invisibles } — the defaults for missing switches.
 * Beyond maxTabs only unsaved documents stay: the draft is their only copy.
 */
export function cleanDraft(v, { maxTabs = DEFAULTS.maxTabs, wrap = DEFAULTS.wrap, invisibles = DEFAULTS.invisibles } = {}) {
	if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
	const list = (Array.isArray(v.tabs) ? v.tabs.map(cleanDoc) : [cleanDoc(v)]).filter(Boolean);
	const seen = new Set();
	const tabs = list.filter(t => !seen.has(t.id) && seen.add(t.id)).filter((t, i) => i < Math.max(1, maxTabs) || t.dirty);
	if (!tabs.length) return null;
	return {
		tabs,
		current: isId(v.current) && seen.has(v.current) ? v.current : null,
		wrap: typeof v.wrap === 'boolean' ? v.wrap : wrap,
		ws: typeof v.ws === 'boolean' ? v.ws : invisibles
	};
}

/* ---------- One draft, several browser tabs ----------

   Every window holds its documents with { rev, base }: rev is the state it shows, base the stored
   state it goes back to (undefined: never stored). rev !== base means changed here since then. */

/** The next revision of a document: now, and always later than the last one */
export const nextRev = (rev = 0) => Math.max(Date.now(), rev + 1);

/** Identifies the stored state of a document: its rev, or for a draft without one a (negative) number made from the text */
export function markOf(doc) {
	if (doc.rev !== undefined) return doc.rev;
	let n = 0x811c9dc5;
	for (let i = 0; i < doc.text.length; i++) n = Math.imul(n ^ doc.text.charCodeAt(i), 0x01000193);
	return -1 - (n >>> 0);
}

/** Whether a document changed in this window since it was last stored */
export const isEdited = tab => tab.rev !== tab.base;

/**
 * Brings the stored documents into a window's own ones: what changed only there is taken over, what
 * changed only here stays, and when both did, both versions stay (the own one under a new id).
 * own: [{ id, text, name, rev, base, … }] in tab order; stored: cleaned documents; closed: Map id → base
 * of the documents closed here since the draft was last written.
 * Returns the tabs in their new order, [{ tab?, doc?, id?, again? }]: tab — one of own (without doc it
 * stays as it is), doc — the stored state it takes over (without tab: a new tab), id — its new id,
 * again — the stored state is older or knows less than the own one, which has to be written again.
 * Documents of own that are not in the list were closed elsewhere.
 */
export function mergeTabs(own, stored, closed = new Map()) {
	const rest = new Map(stored.map(doc => [doc.id, doc]));
	const out = [];
	for (const tab of own) {
		const doc = rest.get(tab.id);
		rest.delete(tab.id);
		if (!doc) {
			if (isEdited(tab)) out.push({ tab });
			continue;
		}
		if (markOf(doc) === tab.base) {
			out.push({ tab });
			continue;
		}
		/* Written by a version that does not know the text is missing (cleanDoc) */
		if (doc.missing && doc.rev === undefined && doc.name === tab.name) {
			out.push({ tab, again: true });
			continue;
		}
		const same = doc.text === tab.text && doc.name === tab.name && doc.dirty === tab.dirty;
		/* Written by a version that knows no line endings and encodings: the ones known here stay */
		if (same && doc.rev === undefined) out.push({ tab, doc: { ...doc, eol: tab.eol, bom: tab.bom, enc: tab.enc } });
		else if (isEdited(tab) && !same) out.push({ doc }, { tab, id: newId() });
		else if (!isEdited(tab) && doc.rev < tab.rev) out.push({ tab, again: true });
		else out.push({ tab, doc });
	}
	/* Documents unknown here go behind the one they follow in the draft */
	stored.forEach((doc, i) => {
		if (!rest.has(doc.id) || (closed.has(doc.id) && closed.get(doc.id) === markOf(doc))) return;
		const prev = stored[i - 1]?.id;
		const at = out.findIndex(e => (e.id ?? (e.tab ?? e.doc).id) === prev);
		out.splice(i === 0 ? 0 : at < 0 ? out.length : at + 1, 0, { doc });
	});
	return out;
}

/**
 * The documents as the draft stores them. Changed documents are always complete; of unchanged files the
 * small ones are, up to `room` characters together — the others keep only their name (missing).
 */
export function packDocs(list, room = MAX_UNCHANGED) {
	const out = new Set();
	const files = list.filter(d => d.name && !d.dirty && d.text).sort((a, b) => a.text.length - b.text.length);
	for (const d of files) {
		room -= d.text.length;
		if (room < 0) out.add(d);
	}
	return list.map(d => {
		const missing = d.missing || out.has(d);
		return {
			id: d.id, text: missing ? '' : d.text, name: d.name, dirty: d.dirty, pos: missing ? 0 : d.pos, rev: d.rev,
			...(d.eol && { eol: d.eol }), ...(d.bom && { bom: true }), ...(d.enc && { enc: d.enc }), ...(missing && { missing: true })
		};
	});
}

/** Documents whose latest changes are neither in a file nor in the draft (after a write that failed) */
export const unstored = list => list.filter(d => d.dirty && isEdited(d));

/* ---------- Files: encoding and line endings ---------- */

/** The line ending most lines of a text have: 'crlf', 'cr' or undefined for LF (also for a tie and a single line) */
export function eolOf(text) {
	let crlf = 0;
	let cr = 0;
	let lf = 0;
	for (let i = text.indexOf('\r'); i !== -1; i = text.indexOf('\r', i + 1)) {
		if (text[i + 1] === '\n') crlf++;
		else cr++;
	}
	for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) lf++;
	lf -= crlf;
	if (crlf > lf && crlf >= cr) return 'crlf';
	return cr > lf ? 'cr' : undefined;
}

const decode = (bytes, enc) => {
	try {
		return new TextDecoder(enc, { fatal: true }).decode(bytes);
	} catch {
		return null;
	}
};

/**
 * The bytes of a file → { text, eol, bom, enc } or null (not a text file). UTF-16 is known by its byte
 * order mark; everything else is UTF-8, and what is not valid UTF-8 is read as Windows-1252, which
 * gives every byte a character.
 */
export function decodeFile(bytes) {
	const [a, b, c] = bytes;
	const enc = a === 0xff && b === 0xfe ? 'utf-16le' : a === 0xfe && b === 0xff ? 'utf-16be' : undefined;
	const out = { text: decode(bytes, enc ?? 'utf-8'), bom: undefined, enc };
	if (out.text !== null) out.bom = !enc && a === 0xef && b === 0xbb && c === 0xbf ? true : undefined;
	else if (!enc) Object.assign(out, { text: decode(bytes, 'windows-1252'), enc: 'windows-1252' });
	if (out.text === null || isBinary(out.text)) return null;
	return { ...out, eol: eolOf(out.text) };
}

/** Text (lines end with LF) → the bytes of the file: line endings, byte order mark and UTF-16 as they
    were read. Windows-1252 becomes UTF-8. */
export function encodeFile(text, { eol, bom, enc } = {}) {
	const nl = EOL[eol];
	const out = nl ? text.replaceAll('\n', nl) : text;
	if (enc !== 'utf-16le' && enc !== 'utf-16be') return new TextEncoder().encode(bom ? `\ufeff${out}` : out);
	const view = new DataView(new ArrayBuffer(2 * out.length + 2));
	const little = enc === 'utf-16le';
	view.setUint16(0, 0xfeff, little);
	for (let i = 0; i < out.length; i++) view.setUint16(2 * i + 2, out.charCodeAt(i), little);
	return new Uint8Array(view.buffer);
}

/** Characters of all tabs of a draft (backup and reset summaries) */
export const draftChars = v => (Array.isArray(v?.tabs) ? v.tabs : []).reduce((n, d) => n + (typeof d?.text === 'string' ? d.text.length : 0), 0);

/** Lines of a text (1 for an empty one) */
export function countLines(v) {
	let n = 1;
	for (let i = v.indexOf('\n'); i !== -1; i = v.indexOf('\n', i + 1)) n++;
	return n;
}

/** Words (runs of non-space) of a text — counted without building an array of them,
   since this runs while a text of several megabytes is typed into */
export function countWords(v) {
	const re = /\S+/g;
	let n = 0;
	while (re.exec(v)) n++;
	return n;
}

/** Characters (code points) of a text: UTF-16 units minus the second half of each surrogate pair
   (the same as [...v].length — a lone surrogate counts as one — without an array per character) */
export function countChars(v) {
	let n = v.length;
	for (let i = 1; i < v.length; i++) {
		const c = v.charCodeAt(i);
		if (c >= 0xdc00 && c <= 0xdfff) {
			const p = v.charCodeAt(i - 1);
			if (p >= 0xd800 && p <= 0xdbff) n--;
		}
	}
	return n;
}

/** Line and column (1-based) of a position */
export function lineCol(v, pos) {
	return { line: countLines(v.slice(0, pos)), col: pos - v.lastIndexOf('\n', pos - 1) };
}

/** A literal text as a regular expression source */
export const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The search pattern: null without a query, undefined for an invalid regular
 * expression, else a global, multi-line RegExp (case-insensitive unless matchCase).
 */
export function pattern(q, { regex = false, matchCase = false } = {}) {
	if (!q) return null;
	try {
		return new RegExp(regex ? q : escapeRe(q), matchCase ? 'gm' : 'gim');
	} catch {
		return undefined;
	}
}

/** [[start, end], …] of every non-empty match (at most max) */
export function findMatches(text, re, max = MAX_MATCHES) {
	const out = [];
	if (!re) return out;
	re.lastIndex = 0;
	let m;
	while ((m = re.exec(text)) && out.length < max) {
		if (m[0] === '') {
			re.lastIndex++;
			continue;
		}
		out.push([m.index, m.index + m[0].length]);
	}
	return out;
}

/** In plain mode the replacement is literal, so '$' must not act as a pattern */
export const replacement = (text, regex) => (regex ? text : text.replace(/\$/g, '$$$$'));

/* The new text of one match: a replacement template as String.replace() reads it ($$ $& $` $' $1 $<name>) */
function expand(to, m, text) {
	const end = m.index + m[0].length;
	return to.replace(/\$(?:([$&`'])|(\d\d?)|<([^>]*)>)/g, (all, sign, digits, name) => {
		if (sign) return { $: '$', '&': m[0], '`': text.slice(0, m.index), "'": text.slice(end) }[sign];
		if (name !== undefined) return m.groups ? (m.groups[name] ?? '') : all;
		/* '$12' is group 12, or group 1 and a '2' when there are fewer */
		const isGroup = n => n > 0 && n < m.length;
		if (isGroup(Number(digits))) return m[Number(digits)] ?? '';
		return digits.length === 2 && isGroup(Number(digits[0])) ? (m[Number(digits[0])] ?? '') + digits[1] : all;
	});
}

/** What the match of re at start…end becomes (to: from replacement()), or null when there is none. The
    pattern sees the whole text, so lookaheads and lookbehinds work */
export function replaceMatch(text, re, start, end, to) {
	const here = new RegExp(re.source, re.flags.replace('g', 'y'));
	here.lastIndex = start;
	const m = here.exec(text);
	return m && start + m[0].length === end ? expand(to, m, text) : null;
}

/** Every non-empty match replaced → { text, n } (n: how many; without the limit of the search) */
export function replaceMatches(text, re, to) {
	const out = [];
	let at = 0;
	let n = 0;
	let m;
	re.lastIndex = 0;
	while ((m = re.exec(text))) {
		if (m[0] === '') {
			re.lastIndex++;
			continue;
		}
		out.push(text.slice(at, m.index), expand(to, m, text));
		at = re.lastIndex;
		n++;
	}
	return { text: n ? out.join('') + text.slice(at) : text, n };
}

/** Binary data? A NUL character does not occur in text files */
export const isBinary = text => text.includes('\u0000');
