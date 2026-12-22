/* JPKCom Desktop — Notes app: the window (loaded when it first opens) — © Jean Pierre Kolb — MIT License

   The list of notes beside the text of the current one (index.js has the
   descriptor, the storage key and the trash type). win.state.notes is the
   open window's handle: the trash restores through it.

   Several browser tabs may show the notes at once. Each window keeps its own
   selected note; what another tab stored is merged note by note (model.js
   mergeNotes()), when its 'storage' event arrives and before every write. */

import Desk from '../../core/api.js';
import { labels, winButton, mod, hasSheet, newId, confirmLoss } from '../kit.js';
import { titleOf, previewOf, search as searchNotes, dropEmpty as withoutEmpty, mergeNotes, unstored } from './model.js';
import { KEY, load } from './index.js';

const { h, t, i18n, store } = Desk;

const noteTitle = n => titleOf(n.text) ?? t('notes.newNote');
const notePreview = n => previewOf(n.text) ?? t('notes.noText');

/* Today: the time; otherwise the date, short */
function shortDate(ms) {
	const d = new Date(ms);
	if (d.toDateString() === new Date().toDateString()) return i18n.fmtTime(d, { hour: '2-digit', minute: '2-digit' });
	return i18n.fmtDate(d, { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function mount(win, body) {
	let data = load();
	/* The stored notes as this window last read or wrote them, and the raw value */
	let base = load().notes;
	let seen = store.get(KEY);
	let shown = null;   // id of the note in the text field: what is typed goes there and nowhere else
	let query = '';
	let saved = true;
	const lb = labels();

	const search = h('input', { type: 'search', class: 'field-input', name: 'notes-search', autocomplete: 'off', spellcheck: 'false' });
	lb.bind(search, 'notes.search', ['aria-label', 'placeholder']);
	const list = lb.bind(h('ul', { class: 'notes-list' }), 'notes.list', ['aria-label']);
	const ta = h('textarea', { class: 'notes-text', name: 'note', spellcheck: 'true' });
	lb.bind(ta, 'notes.text', ['aria-label']);
	lb.bind(ta, 'notes.placeholder', ['placeholder']);
	const meta = h('p', { class: 'notes-meta' });
	const backBtn = lb.bind(h('button', { type: 'button', class: 'notes-back', onclick: () => back() }, Desk.icon('ti-chevron-left')), 'notes.back');
	const root = h('div', { class: 'notes' },
		h('div', { class: 'notes-side' },
			h('label', { class: 'field notes-search' }, Desk.icon('ti-search'), search),
			list),
		h('div', { class: 'notes-main' },
			h('div', { class: 'notes-head' }, backBtn, meta),
			ta));
	body.append(root);

	const newBtn = winButton(win, lb, 'ti-edit', 'notes.newNote', () => create());
	const delBtn = winButton(win, lb, 'ti-trash', 'kit.moveToTrash', () => remove());
	win.addActions(newBtn, delBtn);

	const byId = id => data.notes.find(n => n.id === id);
	const persist = Desk.dom.debounce(() => {
		/* Another tab wrote meanwhile (its event may still be on the way) */
		if (store.get(KEY) !== seen) takeIn();
		saved = store.setJson(KEY, data);
		if (saved) {
			base = data.notes.map(n => ({ ...n }));
			seen = store.get(KEY);
		}
		guard();
		renderMeta();
	}, 300);

	/* ---------- Drawing ---------- */

	function renderList() {
		const found = searchNotes(data.notes, query);
		list.replaceChildren(...found.map(n => h('li', {},
			h('button', { type: 'button', class: 'notes-item', dataset: { id: n.id }, 'aria-current': n.id === data.current ? 'true' : null },
				h('span', { class: 'notes-title', text: noteTitle(n) }),
				h('span', { class: 'notes-sub' },
					h('span', { class: 'notes-date', text: shortDate(n.modified) }),
					h('span', { class: 'notes-preview', text: notePreview(n) }))))));
		if (!found.length) list.append(h('li', { class: 'notes-empty', text: t(query ? 'notes.noResults' : 'notes.empty') }));
	}

	function renderMeta() {
		const n = byId(data.current);
		if (!saved) meta.textContent = t('kit.notSaved');
		else meta.textContent = n ? t('notes.edited', { date: i18n.fmtDate(n.modified, { dateStyle: 'long', timeStyle: 'short' }) }) : '';
		meta.classList.toggle('is-warn', !saved);
		delBtn.disabled = !n;
	}

	function renderEditor() {
		const n = byId(data.current);
		const text = n ? n.text : '';
		if (ta.value !== text) {
			/* Written on in another tab while the cursor is in the field: it stays where it was */
			const keep = n && n.id === shown && document.activeElement === ta;
			const { selectionStart, selectionEnd, scrollTop } = ta;
			ta.value = text;
			if (keep) {
				ta.setSelectionRange(selectionStart, selectionEnd);
				ta.scrollTop = scrollTop;
			}
		}
		shown = n?.id ?? null;
		renderMeta();
	}

	/* ---------- Selecting, creating, removing ---------- */

	/* An emptied note disappears once you move on */
	function dropEmpty(except) {
		const before = data.notes.length;
		data.notes = withoutEmpty(data.notes, except);
		if (data.notes.length !== before) persist();
	}

	function select(id, detail = true) {
		dropEmpty(id);
		data.current = id;
		renderList();
		renderEditor();
		persist();
		if (detail) root.classList.add('is-detail');
	}

	function back() {
		root.classList.remove('is-detail');
		list.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
	}

	function create() {
		const now = Date.now();
		const n = { id: newId(), text: '', created: now, modified: now };
		dropEmpty(null);
		data.notes.push(n);
		query = '';
		search.value = '';
		select(n.id);
		ta.focus();
	}

	/* The shown note is gone: the newest one takes its place */
	function showNewest() {
		data.current = searchNotes(data.notes, '')[0]?.id ?? null;
		root.classList.remove('is-detail');
	}

	function drop(id) {
		data.notes = data.notes.filter(x => x.id !== id);
		if (data.current === id) showNewest();
		renderList();
		renderEditor();
		persist();
	}

	/* Into the trash, no question asked — it can be put back from there. When the trash cannot
	   store it, the note stays, unless the user wants it gone for good */
	async function remove() {
		const n = byId(data.current);
		if (!n) return;
		if (!n.text.trim() || Desk.toTrash('note', noteTitle(n), { ...n })) {
			drop(n.id);
			return;
		}
		const ok = await Desk.dialog.confirm(win, { title: t('kit.trashFull'), text: t('kit.trashFullText', { n: 1 }), ok: t('kit.deleteForGood'), danger: true });
		if (!ok) return;
		const inList = list.contains(document.activeElement);
		drop(n.id);
		if (inList) (list.querySelector('[aria-current="true"]') ?? search).focus({ preventScroll: true });
	}

	ta.addEventListener('input', () => {
		let n = byId(shown);
		if (!n) {
			const now = Date.now();
			n = { id: newId(), text: '', created: now, modified: now };
			data.notes.push(n);
			data.current = shown = n.id;
		}
		n.text = ta.value;
		n.modified = Date.now();
		renderList();
		renderMeta();
		persist();
	});

	search.addEventListener('input', () => {
		query = search.value.trim();
		renderList();
	});

	list.addEventListener('click', e => {
		const btn = e.target.closest('.notes-item');
		if (btn) select(btn.dataset.id);
	});

	/* Arrow keys walk the list, Delete removes the selected note */
	list.addEventListener('keydown', e => {
		const btn = e.target.closest('.notes-item');
		if (!btn) return;
		const items = [...list.querySelectorAll('.notes-item')];
		const i = items.indexOf(btn);
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			const next = items[i + (e.key === 'ArrowDown' ? 1 : -1)];
			if (next) {
				const id = next.dataset.id;
				select(id, false);
				list.querySelector(`[data-id="${Desk.dom.cssEscape(id)}"]`)?.focus();
			}
		} else if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			select(btn.dataset.id, false);
			remove();
			(list.querySelector('[aria-current="true"]') ?? search).focus();
		}
	});

	/* Ctrl/⌘+F: the search field */
	win.el.addEventListener('keydown', e => {
		if (!mod(e) || hasSheet(win)) return;
		if (e.key.toLowerCase() === 'f') {
			e.preventDefault();
			root.classList.remove('is-detail');
			search.focus();
			search.select();
		}
	});

	/* ---------- Other tabs, backups, the trash ---------- */

	/* What another tab stored comes in note by note; what is not written yet here stays. This
	   window keeps showing its note, with the text of the other tab when that is the newer one */
	function takeIn() {
		const theirs = load().notes;
		data.notes = mergeNotes(base, data.notes, theirs, shown);
		base = theirs;
		seen = store.get(KEY);
		if (!byId(data.current)) showNewest();
		renderList();
		renderEditor();
	}

	/* A backup or a reset replaced everything */
	function reload() {
		persist.cancel();
		data = load();
		base = load().notes;
		seen = store.get(KEY);
		saved = true;
		guard();
		renderList();
		renderEditor();
	}

	/* Leaving the page does not wait for the pause in typing (flush() writes only what is pending) */
	const leave = () => persist.flush();
	const hidden = () => { if (document.hidden) leave(); };
	addEventListener('pagehide', leave);
	document.addEventListener('visibilitychange', hidden);

	/* Leaving the page asks while something typed could not be stored — listening only then, since a
	   standing listener may keep the page out of the browser's back/forward cache */
	const onLeave = e => {
		persist.flush();
		if (!saved && unstored(base, data.notes).length) e.preventDefault();
	};
	function guard() {
		if (!saved && unstored(base, data.notes).length) addEventListener('beforeunload', onLeave);
		else removeEventListener('beforeunload', onLeave);
	}

	/* The window closes at once when everything is stored, or could be stored now */
	function beforeClose() {
		persist.flush();
		if (!saved) {
			persist();
			persist.flush();
		}
		return saved || !unstored(base, data.notes).length || confirmLoss(win);
	}

	const offStore = Desk.on('store:change', ({ name, external } = {}) => {
		if (name !== KEY || !external) return;
		takeIn();
		if (!saved) persist();   // the storage was full: perhaps there is room now
	});
	const offRestore = Desk.on('storage:restore', ({ names } = {}) => {
		if (names?.includes(KEY)) reload();
	});
	const offReset = Desk.on('storage:reset', ({ groups } = {}) => {
		if (groups?.includes('notes')) reload();
	});

	win.state.notes = {
		ta, lb, root, search, persist, renderList, renderMeta, dropEmpty, beforeClose,
		/* The trash puts notes back through the open window (index.js), so nothing typed
		   in the last few hundred milliseconds gets lost */
		flush: () => persist.flush(),
		reload(id) {
			takeIn();
			if (!byId(id)) return;
			data.current = id;
			renderList();
			renderEditor();
		},
		off() {
			offStore();
			offRestore();
			offReset();
			removeEventListener('pagehide', leave);
			document.removeEventListener('visibilitychange', hidden);
			removeEventListener('beforeunload', onLeave);
		},
		menu: () => [
			{ label: t('notes.newNote'), run: create },
			{ label: t('kit.moveToTrash'), disabled: !byId(data.current), run: remove },
			'-',
			{ label: t('notes.search'), shortcut: 'Mod+F', run: () => { root.classList.remove('is-detail'); search.focus(); } }
		]
	};

	renderList();
	renderEditor();
}

export default {
	mount,

	focus(win) {
		const a = document.activeElement;
		if (win.el.contains(a) && a !== win.el) return;
		const { ta, root, search } = win.state.notes;
		/* List and text take turns (phone, narrow window): the hidden text cannot take the focus */
		const target = ta.getClientRects().length ? ta : (root.querySelector('.notes-item[aria-current="true"]') ?? search);
		target?.focus({ preventScroll: true });
	},

	menu: win => win.state.notes.menu(),

	relabel(win) {
		win.state.notes.lb.apply();
		win.state.notes.renderList();
		win.state.notes.renderMeta();
	},

	beforeClose: win => win.state.notes?.beforeClose() ?? true,

	unmount(win) {
		const s = win.state.notes;
		s.dropEmpty(null);
		s.persist.flush();
		s.off();
	}
};
