/* JPKCom Desktop — Notes app: stored data, validation, titles, search — © Jean Pierre Kolb — MIT License

   Pure (the tests import it). Storage key 'notes':
     { notes: [{ id, text, created, modified }], current: id | null }
   The first non-empty line of a note is its title, the second its preview. */

import { isId, isNum, newId } from '../kit.js';

/** One stored note → cleaned, or null */
export const cleanNote = n => (n && typeof n === 'object' && isId(n.id) && typeof n.text === 'string' && isNum(n.created) && isNum(n.modified)
	? { id: n.id, text: n.text, created: n.created, modified: n.modified } : null);

/** The stored value → cleaned { notes, current } (duplicate ids dropped), or null when it is no object */
export function cleanNotes(v) {
	if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
	const seen = new Set();
	const notes = (Array.isArray(v.notes) ? v.notes : []).map(cleanNote).filter(n => n && !seen.has(n.id) && seen.add(n.id));
	const current = isId(v.current) && seen.has(v.current) ? v.current : (notes[0]?.id ?? null);
	return { notes, current };
}

const lines = text => text.split('\n').map(l => l.trim()).filter(Boolean);

/** The title of a note (first line, 80 characters), or null for an empty note */
export const titleOf = text => lines(text)[0]?.slice(0, 80) ?? null;

/** The preview of a note (second line, 120 characters), or null */
export const previewOf = text => lines(text)[1]?.slice(0, 120) ?? null;

/** Notes matching a query (case-insensitive substring), newest first */
export function search(notes, query) {
	const q = String(query ?? '').trim().toLowerCase();
	return notes.filter(n => !q || n.text.toLowerCase().includes(q)).sort((a, b) => b.modified - a.modified);
}

/** Drops notes without text, except the one with id keep. Returns the new list. */
export const dropEmpty = (notes, keep) => notes.filter(n => n.id === keep || n.text.trim());

/**
 * Two browser tabs, one storage: the notes of this window and the stored ones become one list, note
 * by note. base: the notes as this window last read or wrote them — it tells an edit from an older
 * state and a deletion from a note the other side does not know yet. A note changed on one side takes
 * that side, one changed on both the newer text (modified); a deletion counts unless the note was
 * edited on the other side. keep: the id of the note this window shows — while empty it stays, though
 * another window dropped it. Returns copies.
 */
export function mergeNotes(base, mine, theirs, keep = null) {
	const was = new Map(base.map(n => [n.id, n]));
	const here = new Map(mine.map(n => [n.id, n]));
	const there = new Map(theirs.map(n => [n.id, n]));
	const edited = n => {
		const b = was.get(n.id);
		return !b || b.text !== n.text || b.modified !== n.modified;
	};
	const out = [];
	for (const n of theirs) {
		const m = here.get(n.id);
		if (!m) {
			if (edited(n)) out.push(n);
		} else out.push(edited(m) && (!edited(n) || m.modified >= n.modified) ? m : n);
	}
	for (const m of mine) if (!there.has(m.id) && (edited(m) || (m.id === keep && !m.text.trim()))) out.push(m);
	return out.map(n => ({ ...n }));
}

/** A note coming back from the trash becomes the current one (a new id when its old one is taken) */
export function restoreNote(data, n) {
	const note = cleanNote(n);
	if (!note) return null;
	if (data.notes.some(x => x.id === note.id)) note.id = newId();
	return { notes: [...data.notes, note], current: note.id };
}
