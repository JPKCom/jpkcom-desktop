/* JPKCom Desktop — Tasks app: the window (loaded when it first opens) — © Jean Pierre Kolb — MIT License

   Input, filters, the list and the status line (index.js has the descriptor,
   the storage key and the trash type). win.state.todo is the open window's
   handle: the trash restores through it.

   Several browser tabs may show the tasks at once. Each window keeps its own
   filter; what another tab stored is merged task by task (model.js
   mergeItems()), when its 'storage' event arrives and before every write.

   A press on the mouse button ends an open edit (blur) before it becomes a
   click. Rows and buttons must still be the same elements when the button is
   released, or the click is lost: such changes wait in whenReleased(). */

import Desk from '../../core/api.js';
import { labels, newId, confirmLoss } from '../kit.js';
import { FILTERS, MAX_TEXT, visible, counts, moveItem, reorder, mergeItems, unstored } from './model.js';
import { KEY, load } from './index.js';

const { h, t, store } = Desk;

const EMPTY = { all: 'todo.emptyAll', open: 'todo.emptyOpen', done: 'todo.emptyDone' };

function mount(win, body) {
	let data = load();
	/* The stored tasks as this window last read or wrote them, and the raw value */
	let base = load().items;
	let seen = store.get(KEY);
	let saved = true;
	let endEdit = null;     // ends the open edit: endEdit() keeps its text, endEdit(false) does not
	let dragging = false;
	let stale = false;      // the list must be drawn again once the edit or the drag is over
	const lb = labels();
	const uid = win.id;

	const input = h('input', { type: 'text', class: 'todo-input', name: 'task', maxlength: String(MAX_TEXT), autocomplete: 'off' });
	lb.bind(input, 'todo.placeholder', ['aria-label', 'placeholder']);
	const addBtn = lb.bind(h('button', { type: 'submit', class: 'todo-add-btn' }, Desk.icon('ti-plus')), 'todo.add');
	const form = h('form', { class: 'todo-add' }, input, addBtn);
	const filterBtns = FILTERS.map(f => h('button', { type: 'button', class: 'todo-filter', dataset: { filter: f } },
		h('span'), h('span', { class: 'todo-count' })));
	const filters = lb.bind(h('div', { class: 'todo-filters', role: 'group' }, filterBtns), 'todo.filter', ['aria-label']);
	const list = lb.bind(h('ul', { class: 'todo-list' }), 'todo.list', ['aria-label']);
	const summary = h('span', { class: 'todo-summary', 'aria-live': 'polite' });
	const clearBtn = lb.bind(h('button', { type: 'button', class: 'btn todo-clear' }), 'todo.clear', ['text']);
	body.append(h('div', { class: 'todo' }, form, filters, list, h('div', { class: 'todo-status' }, summary, clearBtn)));

	const persist = Desk.dom.debounce(() => {
		/* Another tab wrote meanwhile (its event may still be on the way and draws the list) */
		if (store.get(KEY) !== seen) takeIn();
		saved = store.setJson(KEY, data);
		if (saved) {
			base = data.items.map(x => ({ ...x }));
			seen = store.get(KEY);
		}
		guard();
		renderStatus();
	}, 200);
	const byId = id => data.items.find(x => x.id === id);
	const rowOf = id => list.querySelector(`.todo-item[data-id="${Desk.dom.cssEscape(id)}"]`);

	/* ---------- Drawing ---------- */

	let pressed = false;
	let waiting = [];
	/* The click follows the release (on touch screens the whole mouse sequence does): one task later */
	const settle = () => setTimeout(() => {
		if (pressed) return;
		const run = waiting;
		waiting = [];
		for (const fn of run) fn();
	});
	/** Runs fn once no pointer button is down and a click under way has arrived */
	function whenReleased(fn) {
		waiting.push(fn);
		settle();
	}
	const press = e => { if (e.button === 0) pressed = true; };
	const release = () => {
		pressed = false;
		if (waiting.length) settle();
	};
	body.addEventListener('pointerdown', press, true);
	addEventListener('pointerup', release, true);
	addEventListener('pointercancel', release, true);
	/* The browser's own context menu can take the release; a new key means that none is coming */
	body.addEventListener('contextmenu', release, true);
	body.addEventListener('keydown', e => { if (!e.repeat) release(); }, true);

	/* Changes texts only, never the elements (see the header) */
	function renderStatus() {
		const c = counts(data.items);
		summary.textContent = saved
			? t('todo.status', { open: t('todo.statusOpen', { n: c.open }), done: t('todo.statusDone', { n: c.done }) })
			: t('kit.notSaved');
		summary.classList.toggle('is-warn', !saved);
		clearBtn.disabled = !c.done;
		filterBtns.forEach((b, i) => {
			const f = FILTERS[i];
			b.firstChild.textContent = t(`todo.${f}`);
			b.lastChild.textContent = Desk.i18n.fmtNumber(c[f]);
			b.setAttribute('aria-pressed', String(data.filter === f));
		});
	}

	const emptyRow = () => h('li', { class: 'todo-empty', text: t(EMPTY[data.filter]) });

	function render(focusId) {
		endEdit?.();
		stale = false;
		const shown = visible(data.items, data.filter);
		const movable = data.filter === 'all';
		const moveLabel = t('todo.move', { keys: Desk.i18n.keys('Alt') });
		list.replaceChildren(...shown.map(x => {
			const textId = `${uid}-todo-${x.id}`;
			return h('li', { class: ['todo-item', x.done && 'is-done'], dataset: { id: x.id } },
				movable ? h('button', { type: 'button', class: 'todo-grip', tabindex: '-1', 'aria-label': moveLabel, title: moveLabel }, Desk.icon('ti-grip-horizontal')) : null,
				h('input', { type: 'checkbox', class: 'todo-check', props: { checked: x.done }, 'aria-labelledby': textId }),
				h('span', { class: 'todo-text', id: textId, title: t('todo.edit'), text: x.text }),
				h('button', { type: 'button', class: 'todo-del', 'aria-label': t('todo.deleteNamed', { name: x.text }), title: t('kit.moveToTrash') },
					Desk.icon('ti-x')));
		}));
		if (!shown.length) list.append(emptyRow());
		renderStatus();
		if (focusId) rowOf(focusId)?.querySelector('.todo-check')?.focus();
	}

	function update(fn, focusId) {
		fn();
		persist();
		render(focusId);
	}

	/* ---------- Adding, ticking, filtering ---------- */

	form.addEventListener('submit', e => {
		e.preventDefault();
		const text = input.value.trim().slice(0, MAX_TEXT);
		if (!text) return;
		update(() => {
			data.items.push({ id: newId(), text, done: false, created: Date.now() });
			if (data.filter === 'done') data.filter = 'all';
		});
		input.value = '';
		list.lastElementChild?.scrollIntoView?.({ block: 'nearest' });
	});

	filters.addEventListener('click', e => {
		const b = e.target.closest('.todo-filter');
		if (b) update(() => { data.filter = b.dataset.filter; });
	});

	list.addEventListener('change', e => {
		const li = e.target.closest('.todo-item');
		if (!li || !e.target.matches('.todo-check')) return;
		const x = byId(li.dataset.id);
		if (!x) return;
		update(() => { x.done = e.target.checked; }, data.filter === 'all' ? x.id : null);
	});

	/* Tasks leave the list; the focus goes to the next one, in an empty list back to the input */
	function drop(ids, focusNext) {
		const lis = [...list.querySelectorAll('.todo-item')];
		const i = lis.findIndex(li => ids.includes(li.dataset.id));
		const stays = li => !ids.includes(li.dataset.id);
		const next = lis.slice(i + 1).find(stays) ?? lis.slice(0, Math.max(0, i)).findLast(stays);
		update(() => { data.items = data.items.filter(y => !ids.includes(y.id)); }, focusNext ? next?.dataset.id : null);
		if (focusNext && !next) input.focus({ preventScroll: true });
	}

	/* Into the trash, no question asked — a task can be put back from there. Returns the ids of
	   those it cannot store: they stay in the list */
	const refused = items => items.filter(x => !Desk.toTrash('todo', x.text, { ...x })).map(x => x.id);

	/* … unless the user wants them gone for good */
	async function askForGood(ids) {
		const ok = await Desk.dialog.confirm(win, { title: t('kit.trashFull'), text: t('kit.trashFullText', { n: ids.length }), ok: t('kit.deleteForGood'), danger: true });
		if (ok) drop(ids, true);
	}

	function removeItem(id) {
		const x = byId(id);
		if (x && refused([x]).length) askForGood([id]);
		else drop([id], true);
	}

	list.addEventListener('click', e => {
		const del = e.target.closest('.todo-del');
		if (del) removeItem(del.closest('.todo-item').dataset.id);
	});

	/* ---------- Editing in place: double-click, or Enter on the checkbox ---------- */

	function edit(li) {
		const x = byId(li.dataset.id);
		const span = li.querySelector('.todo-text');
		if (!x || !span) return;
		const field = h('input', { type: 'text', class: 'todo-edit', name: 'task-edit', maxlength: String(MAX_TEXT), props: { value: x.text },
			'aria-label': t('todo.edit') });
		const { id } = x;
		const before = { ...x };
		span.replaceWith(field);
		field.focus();
		field.select();
		let done = false;
		/* refocus: ended by Enter or Escape, the focus goes to the checkbox. Otherwise it is on its way
		   somewhere else, perhaps with a click: only this row changes, and only after that click */
		const finish = (keep, refocus) => {
			if (done) return;
			done = true;
			endEdit = null;
			const text = field.value.trim();
			let gone = false;
			if (keep && !text) {
				if (refocus) {
					render(id);
					removeItem(id);
					return;
				}
				const item = byId(id);
				gone = !item || !refused([item]).length;
				if (gone) {
					data.items = data.items.filter(y => y.id !== id);
					persist();
				} else whenReleased(() => askForGood([id]));
			} else if (keep && text !== before.text) {
				/* Deleted in another tab while it was edited here: the edit counts */
				if (!byId(id)) data.items.push({ ...before });
				byId(id).text = text;
				persist();
			}
			if (refocus) {
				render(id);
				return;
			}
			whenReleased(() => {
				if (gone) {
					li.remove();
					if (!list.children.length) list.append(emptyRow());
				}
				const now = byId(id)?.text ?? before.text;
				span.textContent = now;
				li.querySelector('.todo-del').setAttribute('aria-label', t('todo.deleteNamed', { name: now }));
				field.replaceWith(span);
				renderStatus();
				if (stale) draw();
			});
		};
		endEdit = (keep = true) => finish(keep, false);
		field.addEventListener('keydown', e => {
			e.stopPropagation();
			if (e.key === 'Enter') {
				e.preventDefault();
				finish(true, true);
			} else if (e.key === 'Escape') {
				e.preventDefault();
				finish(false, true);
			}
		});
		field.addEventListener('blur', () => finish(true, false));
	}

	list.addEventListener('dblclick', e => {
		const span = e.target.closest('.todo-text');
		if (span) edit(span.closest('.todo-item'));
	});

	/* ---------- Order ---------- */

	function move(id, delta) {
		const next = moveItem(data.items, id, delta);
		if (next) update(() => { data.items = next; }, id);
	}

	list.addEventListener('keydown', e => {
		if (!e.target.matches('.todo-check')) return;
		const li = e.target.closest('.todo-item');
		const id = li.dataset.id;
		if (e.key === 'Enter') {
			e.preventDefault();
			edit(li);
		} else if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			removeItem(id);
		} else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			if (e.altKey && data.filter === 'all') move(id, e.key === 'ArrowUp' ? -1 : 1);
			else (e.key === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling)?.querySelector('.todo-check')?.focus();
		}
	});

	/* Drag by the grip: the row follows the pointer between its neighbours. The list captures the
	   pointer: an element that moves in the document loses it */
	list.addEventListener('pointerdown', e => {
		const grip = e.target.closest('.todo-grip');
		if (!grip || e.button !== 0 || dragging) return;
		e.preventDefault();
		endEdit?.();
		const li = grip.closest('.todo-item');
		const { pointerId } = e;
		dragging = true;
		list.setPointerCapture(pointerId);
		li.classList.add('is-dragging');
		const moveRow = ev => {
			if (ev.pointerId !== pointerId) return;
			const siblings = [...list.querySelectorAll('.todo-item:not(.is-dragging)')];
			const below = siblings.find(s => {
				const r = s.getBoundingClientRect();
				return ev.clientY < r.top + r.height / 2;
			});
			if (below ? li.nextElementSibling === below : li === list.lastElementChild) return;
			if (below) list.insertBefore(li, below);
			else list.append(li);
		};
		const ENDS = ['pointerup', 'pointercancel', 'lostpointercapture'];
		const end = ev => {
			if (ev.pointerId !== pointerId) return;
			list.removeEventListener('pointermove', moveRow);
			for (const type of ENDS) list.removeEventListener(type, end);
			dragging = false;
			li.classList.remove('is-dragging');
			const order = [...list.querySelectorAll('.todo-item')].map(x => x.dataset.id);
			const next = reorder(data.items, order);
			if (next.some((x, i) => x !== data.items[i])) update(() => { data.items = next; });
			else if (stale) draw();
		};
		list.addEventListener('pointermove', moveRow);
		for (const type of ENDS) list.addEventListener(type, end);
	});

	/* Completed tasks go to the trash one by one, so each can be put back */
	clearBtn.addEventListener('click', () => {
		const done = data.items.filter(x => x.done);
		if (!done.length) return;
		const kept = refused(done);
		if (kept.length < done.length) update(() => { data.items = data.items.filter(x => !x.done || kept.includes(x.id)); });
		input.focus({ preventScroll: true });
		if (kept.length) askForGood(kept);
	});

	/* ---------- Other tabs, backups ---------- */

	/* What another tab stored comes in task by task; what is not written yet here stays */
	function takeIn() {
		const theirs = load().items;
		data.items = mergeItems(base, data.items, theirs);
		base = theirs;
		seen = store.get(KEY);
	}

	/* An open edit or a drag keeps its row: the list is drawn afterwards */
	function draw() {
		if (endEdit || dragging) {
			stale = true;
			return;
		}
		const row = document.activeElement?.closest?.('.todo-item');
		render(row && list.contains(row) ? row.dataset.id : null);
	}

	/* A backup or a reset replaced everything */
	function reload() {
		endEdit?.(false);
		persist.cancel();
		data = load();
		base = load().items;
		seen = store.get(KEY);
		saved = true;
		guard();
		render();
	}

	/* Leaving the page does not wait for the pause before saving; an open edit counts as well
	   (nothing is written without a change) */
	const leave = () => {
		endEdit?.();
		persist.flush();
	};
	const hidden = () => { if (document.hidden) leave(); };
	addEventListener('pagehide', leave);
	document.addEventListener('visibilitychange', hidden);

	/* Leaving the page asks while something typed could not be stored — listening only then, since a
	   standing listener may keep the page out of the browser's back/forward cache */
	const onLeave = e => {
		leave();
		if (!saved && unstored(base, data.items).length) e.preventDefault();
	};
	function guard() {
		if (!saved && unstored(base, data.items).length) addEventListener('beforeunload', onLeave);
		else removeEventListener('beforeunload', onLeave);
	}

	/* The window closes at once when everything is stored, or could be stored now */
	function beforeClose() {
		leave();
		if (!saved) {
			persist();
			persist.flush();
		}
		return saved || !unstored(base, data.items).length || confirmLoss(win);
	}

	const offStore = Desk.on('store:change', ({ name, external } = {}) => {
		if (name !== KEY || !external) return;
		takeIn();
		draw();
		if (!saved) persist();   // the storage was full: perhaps there is room now
	});
	const offRestore = Desk.on('storage:restore', ({ names } = {}) => {
		if (names?.includes(KEY)) reload();
	});
	const offReset = Desk.on('storage:reset', ({ groups } = {}) => {
		if (groups?.includes('todos')) reload();
	});

	win.state.todo = {
		input, lb, render, leave, beforeClose,
		/* The trash puts tasks back through the open window (index.js), so nothing typed
		   in the last few hundred milliseconds gets lost */
		flush: () => persist.flush(),
		reload() {
			takeIn();
			draw();
		},
		off() {
			offStore();
			offRestore();
			offReset();
			removeEventListener('pagehide', leave);
			document.removeEventListener('visibilitychange', hidden);
			removeEventListener('beforeunload', onLeave);
			removeEventListener('pointerup', release, true);
			removeEventListener('pointercancel', release, true);
		}
	};
	render();
}

export default {
	mount,

	focus(win) {
		const a = document.activeElement;
		if (!win.el.contains(a) || a === win.el) win.state.todo.input.focus({ preventScroll: true });
	},

	relabel(win) {
		win.state.todo.lb.apply();
		win.state.todo.render();
	},

	beforeClose: win => win.state.todo?.beforeClose() ?? true,

	unmount(win) {
		win.state.todo.leave();
		win.state.todo.off();
	}
};
