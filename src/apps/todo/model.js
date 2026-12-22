/* JPKCom Desktop — Tasks app: stored data, validation, list operations — © Jean Pierre Kolb — MIT License

   Pure (the tests import it). Storage key 'todos':
     { items: [{ id, text, done, created }], filter: 'all' | 'open' | 'done' } */

import { isId, isNum, newId } from '../kit.js';

export const FILTERS = Object.freeze(['all', 'open', 'done']);
/** Longest task text */
export const MAX_TEXT = 500;

/** One stored task → cleaned, or null */
export const cleanItem = x => (x && typeof x === 'object' && isId(x.id) && typeof x.text === 'string' && x.text.length <= MAX_TEXT
	&& typeof x.done === 'boolean' && isNum(x.created)
	? { id: x.id, text: x.text, done: x.done, created: x.created } : null);

/** The stored value → cleaned { items, filter } (duplicate ids dropped), or null when it is no object */
export function cleanTodos(v) {
	if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
	const seen = new Set();
	const items = (Array.isArray(v.items) ? v.items : []).map(cleanItem).filter(x => x && !seen.has(x.id) && seen.add(x.id));
	return { items, filter: FILTERS.includes(v.filter) ? v.filter : 'all' };
}

/** The tasks a filter shows */
export const visible = (items, filter) => items.filter(x => filter === 'all' || (filter === 'done') === x.done);

/** { open, done, all } */
export function counts(items) {
	const open = items.filter(x => !x.done).length;
	return { open, done: items.length - open, all: items.length };
}

/** Swaps a task with its neighbour (delta -1 / 1); returns a new list, or null when it cannot move */
export function moveItem(items, id, delta) {
	const i = items.findIndex(x => x.id === id);
	const j = i + delta;
	if (i < 0 || j < 0 || j >= items.length) return null;
	const out = [...items];
	[out[i], out[j]] = [out[j], out[i]];
	return out;
}

/** Sorts the tasks into the order of ids (after a drag); unknown ids keep their place at the end */
export function reorder(items, ids) {
	const pos = new Map(ids.map((id, i) => [id, i]));
	return items.map((x, i) => [pos.get(x.id) ?? ids.length + i, x]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
}

/**
 * Two browser tabs, one storage: the tasks of this window and the stored ones become one list. base:
 * the tasks as this window last read or wrote them — it tells what changed here from what changed in
 * the other tab. Text and tick are taken from the side that changed them (from here, when both did); a
 * deletion counts unless the task was changed on the other side; an order changed here stays,
 * otherwise the stored one counts. Returns copies.
 */
export function mergeItems(base, mine, theirs) {
	const was = new Map(base.map(x => [x.id, x]));
	const here = new Map(mine.map(x => [x.id, x]));
	const there = new Map(theirs.map(x => [x.id, x]));
	const changed = x => {
		const b = was.get(x.id);
		return !b || b.text !== x.text || b.done !== x.done;
	};
	const out = [];
	for (const x of theirs) {
		const m = here.get(x.id);
		const b = was.get(x.id);
		if (!m) {
			if (changed(x)) out.push({ ...x });
		} else out.push({ ...x, text: m.text !== b?.text ? m.text : x.text, done: m.done !== b?.done ? m.done : x.done });
	}
	for (const m of mine) if (!there.has(m.id) && changed(m)) out.push({ ...m });
	const order = (list, other) => list.filter(x => other.has(x.id)).map(x => x.id).join();
	return order(base, here) === order(mine, was) ? out : reorder(out, mine.map(x => x.id));
}

/** Tasks whose text or tick the storage does not hold (after a write that failed). base: as last read or written */
export function unstored(base, mine) {
	const was = new Map(base.map(x => [x.id, x]));
	return mine.filter(x => was.get(x.id)?.text !== x.text || was.get(x.id).done !== x.done);
}

/** A task coming back from the trash: a new id when its old one is taken again */
export function restoreItem(data, x) {
	const item = cleanItem(x);
	if (!item) return null;
	if (data.items.some(y => y.id === item.id)) item.id = newId();
	return { ...data, items: [...data.items, item] };
}
