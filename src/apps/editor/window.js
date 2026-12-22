/* JPKCom Desktop — Editor app: the window (loaded when it first opens) — © Jean Pierre Kolb — MIT License

   Tabs, gutter, find bar, wrap mirror and status bar (index.js has the
   descriptor, the draft storage, the drop handler and the config section).
   The window writes the draft only after a change of its own, and brings in
   first what a window in another browser tab stored (mergeTabs in model.js).
   win.state.editor is the open window's handle: a dropped file comes in
   through its openFile(). */

import Desk from '../../core/api.js';
import { labels, winButton, hasSheet, mod, sheet, alert, newId } from '../kit.js';
import {
	MAX_MATCHES, MAX_MARKS, MAX_WS_MARKS, WS_MARGIN, WS_RE, WS_CLASS,
	MAX_UNCHANGED, ENCODINGS,
	countLines, countWords, countChars, lineCol, pattern as buildPattern,
	findMatches, replacement as literal, decodeFile, encodeFile,
	markOf, nextRev, isEdited, mergeTabs, packDocs, unstored
} from './model.js';
import { KEY, cfg, readDraft } from './index.js';

const { h, t, i18n, store } = Desk;
/* Above this many characters, words and characters are counted after a pause in typing */
const LAZY_COUNT = 200000;
const LAZY_DELAY = 300;

function mount(win, body) {
	const conf = cfg();
	let lastRaw = store.get(KEY);  // the stored draft as this window knows it
	const saved = readDraft() ?? { tabs: [], current: null, wrap: conf.wrap, ws: conf.invisibles };
	const lb = labels();
	/* { id, name, dirty, pos, eol, bom, enc, missing, rev, base, handle, saving, ta, text } — the fields up to
	   missing as in the draft, rev/base: model.js; handle: a FileSystemFileHandle, only while the window
	   lives; saving: the promise of the last save; text: what the textarea holds */
	const tabs = [];
	let st = null;           // the current tab
	let ta = null;           // its textarea
	let wrapOn = saved.wrap;
	let wsOn = saved.ws;
	let gutterDirty = true;  // line count or line heights may have changed
	let curLine = null;      // gutter element of the line with the cursor
	let counts = null;       // { lines, words, chars } of the current text (null: count again)
	let staleCounts = null;  // a big text: the last words/characters while typing goes on (LAZY_COUNT)
	let countTimer = 0;
	let draftOk = true;
	let view = { wrap: saved.wrap, ws: saved.ws };  // the switches as the draft has them
	let viewSet = false;     // … and whether they were set here since the last write
	let moved = false;       // tabs, their order or the current one changed here since the last write
	const closed = new Map();  // documents closed here since the last write: id → their stored revision
	let escArmed = false;
	let caseOn = false;
	let regexOn = false;
	let matches = [];
	let current = -1;
	let findError = false;
	let note = '';

	/* ---------- DOM ---------- */

	/* Matches are drawn on a layer behind the (transparent) textarea, since a
	   textarea shows no selection while the search field has focus */
	const hlInner = h('div', { class: 'ed-hl-inner' });
	const hl = h('div', { class: 'ed-hl', 'aria-hidden': 'true' }, hlInner);
	/* Invisible characters, faint on a layer of their own — only the lines in view */
	const wsInner = h('div', { class: 'ed-ws-inner' });
	const ws = h('div', { class: 'ed-ws', 'aria-hidden': 'true', hidden: !wsOn }, wsInner);
	/* Wrap mode: a hidden copy of the text in the same width measures how many
	   rows each line takes, so its number can take the same height */
	const mirror = h('div', { class: 'ed-mirror', 'aria-hidden': 'true' });
	const nums = h('div', { class: 'ed-nums' });
	const gutter = h('div', { class: 'ed-gutter', 'aria-hidden': 'true' }, nums);

	const fInput = h('input', { type: 'text', class: 'ed-input', name: 'find', spellcheck: 'false', autocomplete: 'off' });
	const rInput = h('input', { type: 'text', class: 'ed-input', name: 'replace', spellcheck: 'false', autocomplete: 'off' });
	lb.bind(fInput, 'editor.findField', ['aria-label', 'placeholder']);
	lb.bind(rInput, 'editor.replaceField', ['aria-label', 'placeholder']);
	const fCount = h('span', { class: 'ed-count', 'aria-live': 'polite' });
	const toggle = (text, key, onclick) => lb.bind(h('button', { type: 'button', class: 'ed-toggle', 'aria-pressed': 'false', text, onclick }), key);
	const caseBtn = toggle('Aa', 'editor.matchCase', () => {
		caseOn = !caseOn;
		caseBtn.setAttribute('aria-pressed', String(caseOn));
		scan(true);
	});
	const reBtn = toggle('.*', 'editor.regex', () => {
		regexOn = !regexOn;
		reBtn.setAttribute('aria-pressed', String(regexOn));
		scan(true);
	});
	const smallBtn = (glyph, key, onclick) => lb.bind(h('button', { type: 'button', class: 'ed-btn', onclick }, Desk.icon(glyph)), key);
	const textBtn = (key, onclick) => lb.bind(h('button', { type: 'button', class: 'ed-btn ed-btn-text', onclick }), key, ['text']);

	const findBar = h('div', { class: 'ed-find', role: 'search', hidden: true },
		h('div', { class: 'ed-row' },
			h('label', { class: 'ed-field' }, Desk.icon('ti-search'), fInput, fCount),
			caseBtn, reBtn,
			smallBtn('ti-chevron-up', 'editor.prev', () => go(-1)),
			smallBtn('ti-chevron-down', 'editor.next', () => go(1)),
			smallBtn('ti-x', 'editor.closeFind', closeFind)),
		h('div', { class: 'ed-row' },
			h('label', { class: 'ed-field' }, Desk.icon('ti-arrows-exchange'), rInput),
			textBtn('editor.replace', replaceOne),
			textBtn('editor.replaceAll', replaceAll)));
	lb.bind(findBar, 'editor.find', ['aria-label']);

	const sPos = h('span', { class: 'ed-pos' });
	const sCounts = h('span', { class: 'ed-counts' });
	const sEnc = h('span', { class: 'ed-enc', hidden: true });
	const sFile = h('span', { class: 'ed-file' });
	const wrapBtn = lb.bind(h('button', { type: 'button', class: 'ed-wrapbtn', 'aria-pressed': String(wrapOn), onclick: () => setWrap(!wrapOn) }),
		'editor.wrap', ['text']);
	lb.bind(wrapBtn, () => t('editor.wrapTitle', { keys: i18n.keys('Alt+Z') }), ['title']);
	const wsBtn = lb.bind(h('button', { type: 'button', class: 'ed-wsbtn', text: '¶', 'aria-pressed': String(wsOn), onclick: () => setWs(!wsOn) }),
		'editor.ws', ['aria-label']);
	lb.bind(wsBtn, () => t('editor.wsTitle', { keys: i18n.keys('Alt+I') }), ['title']);
	const status = h('div', { class: 'ed-status' }, sPos, sCounts, sEnc, sFile, wsBtn, wrapBtn);

	const measure = h('span', { class: 'ed-measure', 'aria-hidden': 'true', text: 'MMMMMMMMMM' });
	const fileInput = h('input', {
		type: 'file', hidden: true, onchange: () => {
			const file = fileInput.files[0];
			fileInput.value = '';
			if (file) readFile(file, null);
		}
	});

	const idBase = `${win.id}-ed`;
	/* Over the (read-only) text area of a document whose text the draft left out */
	const lostText = h('p', { id: `${idBase}-missing`, dir: 'auto' });
	const lostBox = h('div', { class: 'ed-missing', hidden: true }, lostText,
		lb.bind(h('button', { type: 'button', class: 'btn', onclick: () => openDoc() }), 'editor.open', ['text']));
	const wrapBox = h('div', { class: 'ed-wrap' }, hl, ws, mirror, measure, lostBox);
	const main = h('div', { class: 'ed-main', role: 'tabpanel', id: `${idBase}-panel` }, gutter, wrapBox);
	/* The tablist holds the tabs only; "+" sits beside it in the bar. Each tab's close
	   button is a pointer shortcut (tabindex -1, hidden from assistive technology) —
	   Delete on a tab and Close tab (Alt+W, window menu) do the same from the keyboard */
	const tabList = lb.bind(h('div', { class: 'ed-tablist', role: 'tablist' }), 'editor.tabs', ['aria-label']);
	const addBtn = lb.bind(h('button', { type: 'button', class: 'ed-tab-add', onclick: () => newDoc() }, Desk.icon('ti-plus')), 'editor.newDoc');
	const tabBar = h('div', { class: 'ed-tabs' }, tabList, addBtn);
	const root = h('div', { class: ['ed', wrapOn && 'is-wrap'] }, tabBar, findBar, main, status, fileInput);
	body.append(root);

	win.addActions(
		winButton(win, lb, 'ti-file-plus', 'editor.newDoc', () => newDoc()),
		winButton(win, lb, 'ti-folder-open', 'editor.open', () => openDoc()),
		winButton(win, lb, 'ti-device-floppy', 'editor.save', () => saveDoc(false)),
		winButton(win, lb, 'ti-search', 'editor.find', () => openFind()));

	/* ---------- Rendering ---------- */

	const nameOf = tab => tab.name || t('editor.untitled');

	function renderTitle() {
		win.setTitle(st.dirty ? t('editor.titleEdited', { name: nameOf(st) }) : nameOf(st));
	}

	/* Brings a box to n children; make(i) builds child i. Counted here and added in one go: asking the
	   live list for its length after every change would walk all of it each time */
	function setRows(box, n, make) {
		const have = box.childElementCount;
		const add = document.createDocumentFragment();
		for (let i = have; i < n; i++) add.append(make(i));
		box.append(add);
		for (let i = have; i > n; i--) box.lastElementChild.remove();
	}

	/* One element per line number; the count follows the text step by step */
	function renderGutter() {
		const v = ta.value;
		const n = countLines(v);
		setRows(nums, n, i => h('div', { text: String(i + 1) }));
		gutter.style.setProperty('--digits', String(Math.max(2, String(n).length)));
		if (wrapOn) measureLines(v.split('\n'));
		markLine();
	}

	/* All reads first, then all writes — interleaving would force a layout per line */
	function measureLines(lines) {
		const cs = getComputedStyle(ta);
		const width = ta.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
		mirror.style.width = `${width}px`;
		hlInner.style.width = `${width}px`;
		wsInner.style.width = `${width}px`;
		setRows(mirror, lines.length, () => h('div'));
		const rows = Array.from(mirror.children);
		lines.forEach((line, i) => {
			if (rows[i].textContent !== line) rows[i].textContent = line;
		});
		const heights = rows.map(r => `${r.offsetHeight}px`);
		const kids = Array.from(nums.children);
		heights.forEach((hgt, i) => {
			if (kids[i].style.height !== hgt) kids[i].style.height = hgt;
		});
	}

	function markLine() {
		const el = nums.children[countLines(ta.value.slice(0, ta.selectionStart)) - 1] || null;
		if (el === curLine) return;
		curLine?.classList.remove('is-current');
		el?.classList.add('is-current');
		curLine = el;
	}

	function setWrap(on) {
		wrapOn = on;
		root.classList.toggle('is-wrap', on);
		for (const tab of tabs) tab.ta.setAttribute('wrap', on ? 'soft' : 'off');
		wrapBtn.setAttribute('aria-pressed', String(on));
		if (!on) {
			for (const k of nums.children) k.style.height = '';
			hlInner.style.width = '';
			wsInner.style.width = '';
			mirror.replaceChildren();
		}
		ta.scrollLeft = 0;
		gutterDirty = true;
		wsStale = true;
		refresh();
		renderMarks();
		viewSet = true;
		persist();
	}

	/* A new width re-wraps every line; a new height may bring more lines into view */
	const resizer = new ResizeObserver(() => {
		if (!wrapOn) {
			queueWs();
			return;
		}
		gutterDirty = true;
		wsStale = true;
		refresh();
	});

	/* ---------- Invisible characters ---------- */

	let wsLines = null;  // the text split into lines, null after a change
	let wsFrom = 0;      // lines on the layer: wsFrom … wsTo - 1
	let wsTo = 0;
	let wsTop = 0;       // where line wsFrom starts, measured from the top of the text
	let wsStale = true;  // text, tab, wrap or width changed: draw again even for the same lines

	/* Line at height y of the text: fixed rows, or the wrapped heights of the gutter */
	function lineAt(y, lh, n) {
		if (!wrapOn) return Math.min(n - 1, Math.max(0, Math.floor(y / lh)));
		const kids = nums.children;
		let lo = 0;
		let hi = Math.min(n, kids.length) - 1;
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1;
			if (kids[mid].offsetTop <= y) lo = mid;
			else hi = mid - 1;
		}
		return Math.max(0, lo);
	}

	/* The text itself stays transparent here; only the marks show */
	function renderWs() {
		/* Wrap mode needs the measured gutter first — the next refresh brings it */
		if (!wsOn || (wrapOn && gutterDirty)) return;
		if (!wsLines) {
			wsLines = ta.value.split('\n');
			wsStale = true;
		}
		const n = wsLines.length;
		const cs = getComputedStyle(ta);
		const lh = parseFloat(cs.lineHeight) || 20;
		const y = Math.max(0, ta.scrollTop - (parseFloat(cs.paddingTop) || 0));
		const first = lineAt(y, lh, n);
		const last = lineAt(y + ta.clientHeight, lh, n) + 1;
		if (!wsStale && first >= wsFrom && last <= wsTo) return;
		wsStale = false;
		wsFrom = Math.max(0, first - WS_MARGIN);
		wsTo = Math.min(n, last + WS_MARGIN);
		wsTop = wrapOn ? (nums.children[wsFrom]?.offsetTop ?? wsFrom * lh) : wsFrom * lh;
		const parts = [];
		let budget = MAX_WS_MARKS;
		for (let i = wsFrom; i < wsTo; i++) {
			const line = wsLines[i];
			let at = 0;
			let m;
			WS_RE.lastIndex = 0;
			while (budget > 0 && (m = WS_RE.exec(line))) {
				if (m.index > at) parts.push(line.slice(at, m.index));
				parts.push(h('span', { class: WS_CLASS[m.findIndex((g, k) => k && g)], text: m[0] }));
				at = m.index + m[0].length;
				budget--;
			}
			if (at < line.length) parts.push(line.slice(at));
			if (i < n - 1) parts.push(h('span', { class: 'ed-ws-n' }), '\n');
		}
		wsInner.replaceChildren(...parts);
		syncWs();
	}

	const syncWs = () => {
		wsInner.style.transform = `translate(${-ta.scrollLeft}px, ${wsTop - ta.scrollTop}px)`;
	};

	let wsRaf = 0;
	const queueWs = () => {
		if (wsOn && !wsRaf) {
			wsRaf = requestAnimationFrame(() => {
				wsRaf = 0;
				renderWs();
			});
		}
	};

	function setWs(on) {
		wsOn = on;
		ws.hidden = !on;
		wsBtn.setAttribute('aria-pressed', String(on));
		wsStale = true;
		if (on) refresh();
		else wsInner.replaceChildren();
		viewSet = true;
		persist();
	}

	/* Lines every frame; words and characters of a big text only after a pause in typing
	   (each is a pass over the whole text — the last numbers stay until then) */
	function countsOf(v) {
		if (v.length <= LAZY_COUNT || !staleCounts) {
			staleCounts = null;
			return { lines: countLines(v), words: countWords(v), chars: countChars(v) };
		}
		clearTimeout(countTimer);
		countTimer = setTimeout(() => {
			countTimer = 0;
			resetCounts();
			if (ta) renderStatus();
		}, LAZY_DELAY);
		return { ...staleCounts, lines: countLines(v) };
	}

	/* Another text (tab, file): count it fully at once */
	function resetCounts() {
		counts = null;
		staleCounts = null;
	}

	function renderStatus() {
		const v = ta.value;
		if (!counts) counts = countsOf(v);
		const { line, col } = lineCol(v, ta.selectionStart);
		const sel = ta.selectionEnd - ta.selectionStart;
		sPos.textContent = sel ? t('editor.positionSel', { line, col, n: sel }) : t('editor.position', { line, col });
		sCounts.textContent = t('editor.counts', {
			lines: t('editor.lines', { n: counts.lines }),
			words: t('editor.words', { n: counts.words }),
			chars: t('core.characters', { n: counts.chars })
		});
		sEnc.textContent = ENCODINGS[st.enc] ?? '';
		sEnc.hidden = !st.enc;
		sFile.textContent = note || (draftOk ? nameOf(st) : t('editor.draftFull'));
		sFile.classList.toggle('is-warn', !draftOk && !note);
	}

	let raf = 0;
	const refresh = () => {
		if (raf) return;
		raf = requestAnimationFrame(() => {
			raf = 0;
			if (!ta) return;
			if (gutterDirty) {
				gutterDirty = false;
				renderGutter();
			} else {
				markLine();
			}
			renderWs();
			renderStatus();
		});
	};

	/* ---------- The draft ---------- */

	const persist = Desk.dom.debounce(storeDraft, 400);
	/** Writes now what is still to be written */
	function flush() {
		persist.cancel();
		storeDraft();
	}

	/* Writes this window's changes — none, no write: the draft may be newer than what is shown here */
	function storeDraft() {
		pull();
		if (!moved && !viewSet && !closed.size && !tabs.some(isEdited)) return;
		const docs = tabs.map(tab => {
			tab.pos = tab.ta.selectionStart;
			return { ...tab, text: tab.text, rev: tab.rev > 0 ? tab.rev : nextRev() };
		});
		if (viewSet) view = { wrap: wrapOn, ws: wsOn };
		/* Full: once more without the text of any unchanged file, so that the changed ones fit */
		draftOk = [MAX_UNCHANGED, 0].some(room => {
			const raw = JSON.stringify({ tabs: packDocs(docs, room), current: st?.id ?? null, ...view });
			if (!store.set(KEY, raw)) return false;
			lastRaw = raw;
			return true;
		});
		if (draftOk) {
			tabs.forEach((tab, i) => { tab.rev = tab.base = docs[i].rev; });
			closed.clear();
			moved = viewSet = false;
		}
		guard();
		if (ta) renderStatus();
	}

	/* Brings in what a window in another browser tab stored. gone: the draft was removed (reset) —
	   without that news an unreadable storage must not count as an empty draft */
	function pull(gone = false) {
		const raw = store.get(KEY);
		if (raw === lastRaw || (raw === null && !gone)) return;
		lastRaw = raw;
		const draft = raw === null ? { tabs: [], ...view } : readDraft();
		if (!draft) return;
		view = { wrap: draft.wrap, ws: draft.ws };
		const plan = mergeTabs(tabs, draft.tabs, closed);
		const at = tabs.indexOf(st);
		const current = plan.find(e => e.tab === st);
		const next = plan.map(({ tab, doc, id }) => {
			if (!tab) return makeTab(doc);
			if (id) Object.assign(tab, { id, base: undefined });
			if (doc) takeDoc(tab, doc);
			return tab;
		});
		const dropped = tabs.filter(tab => !next.includes(tab));
		tabs.splice(0, tabs.length, ...(next.length ? next : [makeTab()]));
		if (!current) switchTo(tabs[Math.min(Math.max(at, 0), tabs.length - 1)]);
		else if (current.doc) freshView();
		else renderTabs();
		dropped.forEach(removeTab);
		if (plan.some(e => e.id)) {
			flash(t('editor.bothKept'), 8000);
			Desk.announce(t('editor.bothKept'));
		}
		if (plan.some(e => e.again)) {
			moved = true;
			persist();
		}
	}

	/* Leaving the page asks only while text would be lost: changed here, and the draft could not be stored */
	const onLeave = e => {
		flush();
		if (unstored(tabs).length) e.preventDefault();
	};
	function guard() {
		if (!draftOk && unstored(tabs).length) addEventListener('beforeunload', onLeave);
		else removeEventListener('beforeunload', onLeave);
	}

	/* The last words before the page goes or is put away; back again, another tab may have written */
	const onVisibility = () => (document.visibilityState === 'hidden' ? flush() : pull());
	const onShow = () => pull();
	document.addEventListener('visibilitychange', onVisibility);
	addEventListener('pagehide', flush);
	addEventListener('pageshow', onShow);
	const offStore = Desk.on('store:change', ({ name, external } = {}) => {
		if (name === KEY && external) pull(true);
	});

	/* A short message in the status bar (e.g. "12 replaced") */
	let noteTimer = 0;
	function flash(text, ms = 2500) {
		note = text;
		renderStatus();
		clearTimeout(noteTimer);
		noteTimer = setTimeout(() => {
			note = '';
			if (ta) renderStatus();
		}, ms);
	}

	/* ---------- Editing ---------- */

	function changed() {
		staleCounts = counts ?? staleCounts;
		counts = null;
		gutterDirty = true;
		wsLines = null;
		st.rev = nextRev(st.rev);
		if (!st.dirty) {
			st.dirty = true;
			renderTitle();
			renderTabs();
		}
		if (!findBar.hidden && fInput.value) scan(false);
		refresh();
		persist();
	}

	/* Insert through execCommand so the browser's undo keeps working */
	function insert(a, b, text) {
		if (ta.readOnly) return;
		const before = document.activeElement;
		ta.focus({ preventScroll: true });
		ta.setSelectionRange(a, b);
		const ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
		if (!ok) {
			ta.setRangeText(text, a, b, 'end');
			changed();
		}
		if (before && before !== ta && before.isConnected) before.focus({ preventScroll: true });
	}

	const syncScroll = () => {
		nums.style.transform = `translateY(${-ta.scrollTop}px)`;
		hlInner.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
		if (wsOn) {
			syncWs();
			queueWs();
		}
	};

	/* Every tab's textarea gets the same listeners; they act on the current one */
	function wire(el) {
		el.addEventListener('input', changed);
		for (const type of ['keyup', 'pointerup', 'select', 'focus']) el.addEventListener(type, refresh);
		el.addEventListener('scroll', syncScroll);
		/* Tab inserts a tab; after Esc it moves the focus on as usual (no keyboard trap) */
		el.addEventListener('keydown', e => {
			if (e.key === 'Escape') {
				escArmed = true;
				return;
			}
			if (e.key === 'Tab' && !escArmed && !ta.readOnly && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
				e.preventDefault();
				insert(ta.selectionStart, ta.selectionEnd, '\t');
			}
			if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) escArmed = false;
		});
	}

	/* ---------- Tabs ---------- */

	const pristine = tab => !tab.ta.value && !tab.name && !tab.dirty;

	/* A tab with its textarea, not in the list yet; doc: a stored document, else an empty one */
	function makeTab(doc) {
		const tab = {
			id: doc?.id || newId(), name: null, dirty: false, pos: 0, handle: null, saving: null,
			ta: h('textarea', {
				class: 'ed-text', name: 'document', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
				wrap: wrapOn ? 'soft' : 'off', hidden: true
			})
		};
		Object.defineProperty(tab, 'text', { get: () => tab.ta.value });
		if (doc) takeDoc(tab, doc);
		lb.bind(tab.ta, 'editor.text', ['aria-label']);
		wire(tab.ta);
		wrapBox.append(tab.ta);
		return tab;
	}

	/* The stored state of a document into its tab; one that is open already keeps cursor and scroll */
	function takeDoc(tab, doc) {
		const el = tab.ta;
		if (tab.base === undefined || el.value !== doc.text) {
			const pos = tab.base === undefined ? doc.pos : el.selectionStart;
			const { scrollTop, scrollLeft } = el;
			el.value = doc.text;
			el.setSelectionRange(pos, pos);
			el.scrollTop = scrollTop;
			el.scrollLeft = scrollLeft;
		}
		if (tab.name !== doc.name) tab.handle = null;
		setMeta(tab, doc);
		tab.name = doc.name;
		tab.dirty = doc.dirty;
		tab.pos = el.selectionStart;
		tab.rev = tab.base = markOf(doc);
	}

	/* What belongs to the text of a document besides the text itself */
	function setMeta(tab, { eol, bom, enc, missing = false }) {
		Object.assign(tab, { eol, bom, enc, missing });
		tab.ta.readOnly = missing;
		if (missing) tab.ta.setAttribute('aria-describedby', lostText.id);
		else tab.ta.removeAttribute('aria-describedby');
	}

	function removeTab(tab) {
		resizer.unobserve(tab.ta);
		tab.ta.remove();
	}

	/* A new tab right of the current one */
	function addTab() {
		if (tabs.length >= conf.maxTabs) {
			flash(t('editor.tooManyTabs', { n: conf.maxTabs }));
			return null;
		}
		const tab = makeTab();
		tabs.splice(st ? tabs.indexOf(st) + 1 : tabs.length, 0, tab);
		return tab;
	}

	/* The user goes to a tab: the draft remembers it */
	function goTo(tab) {
		if (tab === st) return;
		switchTo(tab);
		moved = true;
		persist();
	}

	/* The current tab shows another text: gutter, mirror and counts start from scratch */
	function freshView() {
		resetCounts();
		nums.replaceChildren();
		mirror.replaceChildren();
		curLine = null;
		gutterDirty = true;
		wsLines = null;
		renderLost();
		syncScroll();
		renderTitle();
		renderTabs();
		if (!findBar.hidden && fInput.value) scan(false);
		else renderMarks();
		refresh();
	}

	function renderLost() {
		lostBox.hidden = !st.missing;
		lostText.textContent = st.missing ? t('editor.missingText', { name: nameOf(st) }) : '';
	}

	/* The focus moves on with the text when it was there; the find bar and the tabs keep it */
	function switchTo(tab) {
		if (!tab || tab === st) return;
		const hadFocus = !!st && document.activeElement === st.ta;
		if (st) {
			st.ta.hidden = true;
			resizer.unobserve(st.ta);
		}
		st = tab;
		ta = tab.ta;
		ta.hidden = false;
		resizer.observe(ta);
		if (hadFocus) ta.focus({ preventScroll: true });
		freshView();
	}

	function renderTabs() {
		const focused = document.activeElement?.closest?.('.ed-tab')?.dataset.id;
		tabList.replaceChildren(...tabs.map(tab => {
			const name = nameOf(tab);
			const isCurrent = tab === st;
			return h('div', { class: ['ed-tab', isCurrent && 'is-current', tab.dirty && 'is-dirty'], dataset: { id: tab.id } },
				h('button', {
					type: 'button', role: 'tab', class: 'ed-tab-btn', id: `${idBase}-${tab.id}`, title: name,
					'aria-label': tab.dirty ? t('editor.titleEdited', { name }) : null,
					'aria-selected': String(isCurrent), 'aria-controls': main.id, 'aria-keyshortcuts': 'Delete', tabindex: isCurrent ? '0' : '-1',
					onclick: () => {
						goTo(tab);
						ta.focus({ preventScroll: true });
					}
				},
				h('span', { class: 'ed-tab-name', text: name }),
				tab.dirty ? h('span', { class: 'ed-tab-dot', 'aria-hidden': 'true' }) : null),
				h('button', {
					type: 'button', class: 'ed-tab-close', tabindex: '-1', 'aria-hidden': 'true', 'aria-label': t('editor.closeTabNamed', { name }), title: t('editor.closeTab'),
					onclick: () => closeTab(tab)
				}, Desk.icon('ti-x')));
		}));
		main.setAttribute('aria-labelledby', `${idBase}-${st?.id}`);
		if (focused) tabList.querySelector(`.ed-tab[data-id="${Desk.dom.cssEscape(focused)}"] .ed-tab-btn`)?.focus({ preventScroll: true });
	}

	/* A changed tab asks first; the last tab closing leaves a fresh, empty one */
	async function closeTab(tab) {
		if (tab.dirty) {
			goTo(tab);
			if (!(await confirmDiscard(tab))) return;
		}
		const i = tabs.indexOf(tab);
		if (i < 0) return;
		tabs.splice(i, 1);
		removeTab(tab);
		if (tab.base !== undefined) closed.set(tab.id, tab.base);
		if (st === tab) {
			st = null;
			goTo(tabs[Math.min(i, tabs.length - 1)] || addTab());
		} else {
			renderTabs();
			persist();
		}
		ta.focus({ preventScroll: true });
	}

	function stepTab(dir) {
		const i = tabs.indexOf(st);
		goTo(tabs[(i + dir + tabs.length) % tabs.length]);
	}

	/* Arrow keys walk the tabs (and select them), Delete closes one */
	tabList.addEventListener('keydown', e => {
		const btn = e.target.closest('.ed-tab-btn');
		if (!btn) return;
		const tab = tabs.find(x => `${idBase}-${x.id}` === btn.id);
		const i = tabs.indexOf(tab);
		/* Mirrored for right-to-left languages: → walks towards the end of the line */
		const rtl = getComputedStyle(tabList).direction === 'rtl';
		const fwd = rtl ? 'ArrowLeft' : 'ArrowRight';
		const bwd = rtl ? 'ArrowRight' : 'ArrowLeft';
		const to = { [fwd]: i + 1, [bwd]: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
		if (to !== undefined) {
			e.preventDefault();
			goTo(tabs[(to + tabs.length) % tabs.length]);
			tabList.querySelector('.ed-tab.is-current .ed-tab-btn')?.focus();
		} else if (e.key === 'Delete') {
			e.preventDefault();
			closeTab(tab);
		}
	});

	/* ---------- Documents and files ---------- */

	/* A file read by decodeFile() into the current tab (a fresh textarea value clears its undo — it is new) */
	function setDoc(doc, name, fileHandle) {
		ta.value = doc.text;
		st.name = name;
		st.dirty = false;
		st.handle = fileHandle;
		st.rev = nextRev(st.rev);
		setMeta(st, doc);
		ta.setSelectionRange(0, 0);
		ta.scrollTop = 0;
		ta.scrollLeft = 0;
		freshView();
		flush();
	}

	/* text: what the file holds now — anything typed while it was written is still unsaved */
	function markSaved(tab, name, text) {
		tab.name = name;
		tab.dirty = tab.text !== text;
		if (tab.enc === 'windows-1252') tab.enc = undefined;
		tab.rev = nextRev(tab.rev);
		/* The tab or the window was closed meanwhile */
		if (!ta || !tabs.includes(tab)) return;
		renderTitle();
		renderTabs();
		flush();
	}

	/* true when it is fine to give the document up */
	async function confirmDiscard(tab) {
		if (!tab.dirty) return true;
		const r = await sheet(win, {
			title: t('editor.askSave', { name: nameOf(tab) }),
			text: t('editor.askSaveText'),
			buttons: [
				{ id: 'discard', label: t('editor.discard'), danger: true },
				{ id: 'cancel', label: t('core.cancel') },
				{ id: 'save', label: t('editor.doSave'), primary: true }
			],
			cancel: 'cancel'
		});
		if (r === 'save') return (await saveDoc(false, tab)) && !tab.dirty;
		return r === 'discard';
	}

	function newDoc() {
		/* At the tab limit addTab() only shows a note; the focus still goes back to the text */
		const tab = addTab();
		if (tab) {
			tab.rev = nextRev();
			goTo(tab);
		}
		ta.focus();
	}

	async function readFile(file, fileHandle) {
		if (file.size > conf.maxFileBytes) {
			alert(win, { title: t('editor.tooBig'), text: t('editor.tooBigText', { name: file.name, size: i18n.fmtBytes(conf.maxFileBytes) }) });
			return false;
		}
		let doc;
		try {
			doc = decodeFile(new Uint8Array(await file.arrayBuffer()));
		} catch {
			alert(win, { title: t('editor.readError'), text: file.name });
			return false;
		}
		if (!ta) return false;
		if (!doc) {
			alert(win, { title: t('editor.notText'), text: t('editor.notTextText', { name: file.name }) });
			return false;
		}
		/* The tab still waiting for this file's text, or an empty, unnamed one takes it; otherwise it
		   gets a tab of its own */
		const tab = tabs.find(x => x.missing && x.name === file.name) ?? (pristine(st) ? st : addTab());
		if (!tab) return false;
		goTo(tab);
		setDoc(doc, file.name, fileHandle);
		ta.focus();
		if (doc.enc === 'windows-1252') alert(win, { title: t('editor.oldEncoding'), text: t('editor.oldEncodingText', { name: file.name }) });
		return true;
	}

	/* The browser's real file dialog where it exists (Save writes back into the same file);
	   otherwise a file input — Save then downloads the text */
	async function openDoc() {
		if (typeof window.showOpenFilePicker === 'function') {
			try {
				const [fh] = await window.showOpenFilePicker();
				await readFile(await fh.getFile(), fh);
			} catch (err) {
				if (err?.name !== 'AbortError') alert(win, { title: t('editor.readError'), text: err?.message ?? '' });
			}
		} else {
			fileInput.click();
		}
	}

	async function write(fh, data) {
		const w = await fh.createWritable();
		await w.write(data);
		await w.close();
	}

	/* The document is fixed at the start: while a save waits, another tab may become the current one.
	   Saves of one document run one after the other → Promise<boolean> */
	function saveDoc(as, tab = st) {
		tab.saving = Promise.resolve(tab.saving).then(() => saveTab(as, tab));
		return tab.saving;
	}

	async function saveTab(as, tab) {
		if (!ta || !tabs.includes(tab)) return false;
		if (tab.missing) {
			await alert(win, { title: t('editor.missing'), text: t('editor.missingText', { name: nameOf(tab) }) });
			return false;
		}
		const picker = typeof window.showSaveFilePicker === 'function';
		/* Asked before the picker, which already empties the file it returns. A download never
		   touches the original */
		if (tab.enc === 'windows-1252' && !as && (tab.handle || picker)) {
			const r = await askConvert(tab);
			if (r === 'as') as = true;
			else if (r !== 'convert') return false;
		}
		const name = tab.name || `${t('editor.untitled')}.txt`;
		try {
			let fh = as ? null : tab.handle;
			if (!fh && picker) fh = await window.showSaveFilePicker({ suggestedName: name });
			const { text } = tab;
			const data = encodeFile(text, tab);
			if (fh) {
				await write(fh, data);
				tab.handle = fh;
			} else {
				Desk.dom.saveFile(data, name, 'text/plain;charset=utf-8');
			}
			markSaved(tab, fh?.name ?? name, text);
			return true;
		} catch (err) {
			if (err?.name !== 'AbortError') alert(win, { title: t('editor.writeError'), text: err?.message ?? '' });
			return false;
		}
	}

	/* Without a file handle "Save" asks for the place anyway, so "Save as" would be the same */
	const askConvert = tab => sheet(win, {
		title: t('editor.askConvert', { name: nameOf(tab) }),
		text: t('editor.askConvertText'),
		buttons: [
			{ id: 'cancel', label: t('core.cancel') },
			...(tab.handle ? [{ id: 'as', label: t('editor.saveAs') }] : []),
			{ id: 'convert', label: t('editor.doConvert'), primary: true }
		],
		cancel: 'cancel'
	});

	/* ---------- Find and replace ---------- */

	let charWidth = 0;
	function reveal(pos) {
		const v = ta.value;
		const cs = getComputedStyle(ta);
		const lh = parseFloat(cs.lineHeight) || 20;
		const pad = parseFloat(cs.paddingTop) || 0;
		if (!charWidth) charWidth = measure.getBoundingClientRect().width / 10 || 8;
		const line = countLines(v.slice(0, pos)) - 1;
		const start = v.lastIndexOf('\n', pos - 1) + 1;
		const col = pos - start;
		let top = pad + line * lh;
		if (wrapOn) {
			/* Top of the line plus the rows the text before pos fills inside it */
			const probe = h('div', { text: v.slice(start, pos) });
			mirror.append(probe);
			top = pad + (nums.children[line]?.offsetTop ?? line * lh) + Math.max(0, probe.offsetHeight - lh);
			probe.remove();
		}
		if (top < ta.scrollTop || top + lh > ta.scrollTop + ta.clientHeight) ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
		if (wrapOn) return;
		const x = col * charWidth;
		if (x < ta.scrollLeft || x > ta.scrollLeft + ta.clientWidth - 60) ta.scrollLeft = Math.max(0, x - ta.clientWidth / 3);
	}

	const pattern = () => buildPattern(fInput.value, { regex: regexOn, matchCase: caseOn });

	/* select: jump to the first match at or after the cursor */
	function scan(select) {
		const re = pattern();
		findError = re === undefined;
		matches = [];
		current = -1;
		fInput.setAttribute('aria-invalid', String(findError));
		if (re) {
			matches = findMatches(ta.value, re, MAX_MATCHES);
			const s = ta.selectionStart;
			const e = ta.selectionEnd;
			current = matches.findIndex(([a, b]) => a === s && b === e);
		}
		if (select && matches.length) {
			const from = ta.selectionStart;
			const i = matches.findIndex(([a]) => a >= from);
			pick(i === -1 ? 0 : i);
		} else {
			renderCount();
		}
	}

	function renderMarks() {
		if (findBar.hidden || !matches.length) {
			hlInner.replaceChildren();
			return;
		}
		const v = ta.value;
		const parts = [];
		let at = 0;
		matches.slice(0, MAX_MARKS).forEach(([a, b], i) => {
			parts.push(v.slice(at, a), h('mark', { class: i === current ? 'is-current' : null, text: v.slice(a, b) }));
			at = b;
		});
		hlInner.replaceChildren(...parts);
	}

	function renderCount() {
		renderMarks();
		if (findError) fCount.textContent = t('editor.badRegex');
		else if (!fInput.value) fCount.textContent = '';
		else if (!matches.length) fCount.textContent = t('editor.noMatch');
		else fCount.textContent = t('editor.matchOf', { current: current < 0 ? '–' : current + 1, total: matches.length });
		fCount.classList.toggle('is-warn', findError || (!!fInput.value && !matches.length));
	}

	function pick(i) {
		current = i;
		const [a, b] = matches[i];
		ta.setSelectionRange(a, b);
		reveal(a);
		renderCount();
		refresh();
	}

	function go(dir) {
		if (!fInput.value) {
			openFind();
			return;
		}
		if (!matches.length) scan(false);
		if (!matches.length) return;
		let i;
		if (dir > 0) {
			i = matches.findIndex(([a]) => a >= ta.selectionEnd);
			if (i === -1) i = 0;
		} else {
			i = matches.findLastIndex(([a]) => a < ta.selectionStart);
			if (i === -1) i = matches.length - 1;
		}
		pick(i);
	}

	function replaceOne() {
		const re = pattern();
		if (!re) return;
		const s = ta.selectionStart;
		const e = ta.selectionEnd;
		const hit = matches.find(([a, b]) => a === s && b === e);
		if (!hit) {
			go(1);
			return;
		}
		const single = new RegExp(re.source, re.flags.replace('g', ''));
		const out = ta.value.slice(s, e).replace(single, literal(rInput.value, regexOn));
		insert(s, e, out);
		scan(false);
		ta.setSelectionRange(s + out.length, s + out.length);
		go(1);
	}

	function replaceAll() {
		const re = pattern();
		if (!re) return;
		scan(false);
		const n = matches.length;
		if (!n) return;
		const out = ta.value.replace(re, literal(rInput.value, regexOn));
		const keep = ta.scrollTop;
		insert(0, ta.value.length, out);
		ta.setSelectionRange(0, 0);
		ta.scrollTop = keep;
		scan(false);
		flash(t('editor.replaced', { n }));
	}

	function openFind() {
		findBar.hidden = false;
		const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
		if (sel && !sel.includes('\n')) fInput.value = sel;
		fInput.focus();
		fInput.select();
		scan(false);
	}

	function closeFind() {
		findBar.hidden = true;
		renderMarks();
		ta.focus({ preventScroll: true });
	}

	fInput.addEventListener('input', () => scan(true));
	fInput.addEventListener('keydown', e => {
		if (e.key === 'Enter') {
			e.preventDefault();
			go(e.shiftKey ? -1 : 1);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			closeFind();
		}
	});
	rInput.addEventListener('keydown', e => {
		if (e.key === 'Enter') {
			e.preventDefault();
			if (mod(e)) replaceAll();
			else replaceOne();
		} else if (e.key === 'Escape') {
			e.preventDefault();
			closeFind();
		}
	});

	/* ---------- Shortcuts (only while this window has focus) ---------- */

	win.el.addEventListener('keydown', e => {
		if (hasSheet(win)) return;
		if (e.altKey && !e.ctrlKey && !e.metaKey) {
			const act = {
				KeyZ: () => setWrap(!wrapOn), KeyI: () => setWs(!wsOn), KeyT: newDoc, KeyW: () => closeTab(st),
				PageDown: () => stepTab(1), PageUp: () => stepTab(-1)
			}[e.code];
			if (act) {
				e.preventDefault();
				act();
				return;
			}
		}
		if (!mod(e)) return;
		const k = e.key.toLowerCase();
		if (k === 's') {
			e.preventDefault();
			saveDoc(e.shiftKey);
		} else if (k === 'o') {
			e.preventDefault();
			openDoc();
		} else if (k === 'f') {
			e.preventDefault();
			openFind();
		} else if (k === 'g') {
			e.preventDefault();
			go(e.shiftKey ? -1 : 1);
		}
	});

	/* ---------- Closing the window ---------- */

	/* The cursors go into the draft as well */
	function flushAll() {
		if (tabs.some(tab => tab.ta.selectionStart !== tab.pos)) moved = true;
		flush();
	}

	/* The draft keeps every tab, so closing loses nothing — unless the browser could not
	   store it (storage full or blocked): then changed documents are saved first or given up */
	function beforeClose() {
		flushAll();
		const dirty = unstored(tabs);
		if (!dirty.length) return true;
		return (async () => {
			const r = await sheet(win, {
				title: t('editor.askClose', { n: dirty.length }),
				text: t('editor.askCloseText'),
				buttons: [
					{ id: 'discard', label: t('editor.discard'), danger: true },
					{ id: 'cancel', label: t('core.cancel') },
					{ id: 'save', label: t('editor.doSave'), primary: true }
				],
				cancel: 'cancel'
			});
			if (r === 'discard') return true;
			if (r !== 'save') return false;
			for (const tab of dirty) {
				if (!tabs.includes(tab)) continue;
				goTo(tab);
				if (!(await saveDoc(false, tab)) || tab.dirty) return false;
			}
			return true;
		})();
	}

	win.state.editor = {
		first: true, persist, lb, reveal, resizer, renderTitle, renderStatus, renderCount, renderTabs, renderLost, beforeClose,
		get ta() { return ta; },
		/* A file from outside (the drop handler in index.js): its own tab → Promise<boolean> */
		openFile: file => readFile(file, null),
		menu: () => [
			{ label: t('editor.newDoc'), shortcut: 'Alt+T', run: newDoc },
			{ label: t('editor.open'), shortcut: 'Mod+O', run: openDoc },
			'-',
			{ label: t('editor.closeTab'), shortcut: 'Alt+W', run: () => closeTab(st) },
			{ label: t('editor.nextTab'), shortcut: 'Alt+PageDown', disabled: tabs.length < 2, run: () => stepTab(1) },
			{ label: t('editor.prevTab'), shortcut: 'Alt+PageUp', disabled: tabs.length < 2, run: () => stepTab(-1) },
			'-',
			{ label: t('editor.save'), shortcut: 'Mod+S', disabled: st.missing, run: () => saveDoc(false) },
			{ label: t('editor.saveAs'), shortcut: 'Mod+Shift+S', disabled: st.missing, run: () => saveDoc(true) },
			'-',
			{ label: t('editor.find'), shortcut: 'Mod+F', run: openFind },
			{ label: t('editor.wrapMenu'), shortcut: 'Alt+Z', checkbox: true, checked: wrapOn, run: () => setWrap(!wrapOn) },
			{ label: t('editor.ws'), shortcut: 'Alt+I', checkbox: true, checked: wsOn, run: () => setWs(!wsOn) }
		],
		close() {
			/* First: it may bring in changes from outside, which asks for new frames and timers */
			flushAll();
			persist.cancel();
			resizer.disconnect();
			cancelAnimationFrame(raf);
			cancelAnimationFrame(wsRaf);
			clearTimeout(noteTimer);
			clearTimeout(countTimer);
			offStore();
			document.removeEventListener('visibilitychange', onVisibility);
			removeEventListener('pagehide', flush);
			removeEventListener('pageshow', onShow);
			removeEventListener('beforeunload', onLeave);
			ta = null;
		}
	};

	tabs.push(...(saved.tabs.length ? saved.tabs.map(makeTab) : [makeTab()]));
	switchTo(tabs.find(tab => tab.id === saved.current) || tabs[0]);
}

export default {
	mount,

	focus(win) {
		const ed = win.state.editor;
		if (!ed?.ta) return;
		const a = document.activeElement;
		if (win.el.contains(a) && a !== win.el) return;
		ed.ta.focus({ preventScroll: true });
		if (ed.first) {
			/* First open: bring the restored cursor into view once the window has its size */
			ed.first = false;
			requestAnimationFrame(() => { if (ed.ta) ed.reveal(ed.ta.selectionStart); });
		}
	},

	menu: win => win.state.editor?.menu() ?? [],

	relabel(win) {
		const ed = win.state.editor;
		ed.lb.apply();
		ed.renderTitle();
		ed.renderTabs();
		ed.renderStatus();
		ed.renderCount();
		ed.renderLost();
	},

	beforeClose: win => win.state.editor?.beforeClose() ?? true,

	unmount(win) {
		win.state.editor?.close();
	}
};
