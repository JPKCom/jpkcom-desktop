/* JPKCom Desktop — move and resize a window without dragging: arrow keys or single clicks — © Jean Pierre Kolb — MIT License

   "Move …" and "Resize …" in the Window menu and in a title bar's menu open
   a small bar above the dock with four direction buttons, Cancel and Done.
   While it is open:

     ← → ↑ ↓          move the window, or its right and bottom edge (Shift: small steps)
     Enter            keeps what is shown          Esc   puts the window back
     Tab, then Enter or Space: the buttons, for the keyboard as well

   Enter and Esc count once, however long they are held — only a direction
   button repeats its step. In a web window the page has the focus again at
   once, and gets the repeats of a key that is still held.

   A window that is zoomed or tiled becomes free with its own rectangle; put
   back — or left alone — it returns to its layout. Steps start from what is
   shown and write only what they change (wm.rect), as dragging does: a small
   browser window does not change the size the person wants. Anything else
   (a click elsewhere, another popover, Tab out of the bar, window blur,
   resize, a language switch) closes the bar and keeps the window as it is.

   Service 'arrange': { move(win?), resize(win?), close(), isOpen() }. Not in
   compact mode; a fixed window can only be moved. */

import { on, emit } from '../core/bus.js';
import { t } from '../core/i18n.js';
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { announce } from '../core/a11y.js';
import { isCompact, clamp } from '../core/env.js';
import { registry } from '../core/registry.js';
import { config } from '../core/config.js';
import { wm, movedRect } from './wm.js';

const STEP = 20;
const FINE = 1;

/* key → [axis, direction, icon, label while moving, label while resizing] — physical directions, also right to left */
const DIRS = {
	ArrowLeft: ['x', -1, 'ti-chevron-left', 'wm.moveLeft', 'wm.narrower'],
	ArrowUp: ['y', -1, 'ti-chevron-up', 'wm.moveUp', 'wm.shorter'],
	ArrowDown: ['y', 1, 'ti-chevron-down', 'wm.moveDown', 'wm.taller'],
	ArrowRight: ['x', 1, 'ti-chevron-right', 'wm.moveRight', 'wm.wider']
};

/**
 * One axis of a rectangle made d longer or shorter (pure): → [position, length]. The far edge moves;
 * once it is at the end of the room the near edge gives way, so the window grows on. A part that lies
 * outside already stays there. Limits: min and the room.
 */
export function stepped(pos, len, d, min, room) {
	const next = clamp(len + d, Math.min(min, len), Math.max(room, len));
	const over = next > len ? Math.max(0, pos + next - Math.max(room, pos + len)) : 0;
	return [pos - over, next];
}

/**
 * Whose is an Enter or Esc that is held down? The bar's from the press that opened or closed it until the
 * next press: its repeats must neither close the bar at once nor reach the window that has the focus then.
 * → (key, repeat, open) → true for a repeat that goes no further (pure)
 */
export function heldKeys() {
	const mine = { Enter: false, Escape: false };
	return (key, repeat, open) => {
		if (!Object.hasOwn(mine, key)) return false;
		if (open || !repeat) mine[key] = open;
		return repeat && mine[key];
	};
}

/** Wires the bar (once, from src/wm/index.js). Returns the service object. */
export function initArrange() {
	let now = null;   // { win, mode, el, before: { rect, layout }, moved }

	const [minW, minH] = config.wm.minSize;

	function say(win, mode) {
		const r = wm.rectOf(win);
		announce(mode === 'move'
			? t('wm.position', { x: Math.round(r.x), y: Math.round(r.y) })
			: t('wm.size', { w: Math.round(r.w), h: Math.round(r.h) }));
	}

	function step(key, fine, animated = true) {
		const { win, mode } = now;
		const [axis, dir] = DIRS[key];
		const d = dir * (fine ? FINE : STEP);
		const free = wm.area().h;
		const ws = { w: wm.workspace.clientWidth, h: wm.workspace.clientHeight, free };
		const r = wm.rectOf(win);
		const to = {};
		if (mode === 'move') to[axis] = movedRect(r, axis === 'x' ? d : 0, axis === 'y' ? d : 0, ws)[axis];
		else if (axis === 'x') [to.x, to.w] = stepped(r.x, r.w, d, minW, ws.w);
		else [to.y, to.h] = stepped(r.y, r.h, d, minH, free);
		if (Object.keys(to).some(k => to[k] !== r[k])) {
			now.moved = true;
			const set = () => wm.rect(win, { ...wm.rect(win), ...to });
			if (animated) wm.animate(win, set);
			else set();
		}
		/* At the end of the room, too: the same numbers again say that nothing moved */
		say(win, mode);
	}

	/* keep: what is shown stays; focus: back into the window */
	function finish(keep, { focus = true } = {}) {
		if (!now) return;
		const { win, mode, el, before, moved } = now;
		now = null;
		/* The focus must not fall to <body> with the bar: search and All apps give it back to where it was */
		const had = el.contains(document.activeElement);
		el.remove();
		if (wm.get(win.app.id) !== win) return;
		if (!keep || !moved) {
			wm.animate(win, () => {
				if (moved) wm.rect(win, before.rect);
				if (before.layout) wm.setLayout(win, before.layout);
			});
		}
		if (focus || (had && !win.min && wm.active() === win)) wm.show(win);
		if (!keep) announce(t('wm.restored'));
		else if (moved) say(win, mode);
	}

	function start(mode, win = wm.active()) {
		finish(true, { focus: false });
		if (!win || wm.get(win.app.id) !== win || isCompact() || (mode === 'resize' && win.app.fixed)) return false;
		emit('popovers:close', { except: 'arrange' });
		if (win.min) wm.unminimize(win);
		wm.focus(win);
		const before = { rect: wm.rect(win), layout: win.layout };
		if (win.layout) wm.animate(win, () => wm.setLayout(win, null, { quiet: true }));

		/* role=application: a screen reader hands the arrow keys on instead of reading with them */
		const el = h('div', {
			class: 'arrange', role: 'application', tabindex: '-1', dataset: { contextmenu: 'none' },
			'aria-labelledby': 'arrange-title', 'aria-describedby': 'arrange-hint'
		},
		h('p', { class: 'arrange-title', id: 'arrange-title', text: t(mode === 'move' ? 'wm.moveName' : 'wm.resizeName', { name: registry.name(win.app) }) }),
		h('p', { class: 'arrange-hint', id: 'arrange-hint', text: t(mode === 'move' ? 'wm.moveHint' : 'wm.resizeHint') }),
		h('div', { class: 'arrange-btns' },
			Object.entries(DIRS).map(([key, [, , glyph, moveKey, resizeKey]]) => {
				const label = t(mode === 'move' ? moveKey : resizeKey);
				return h('button', { type: 'button', class: 'tilemenu-btn', 'aria-label': label, title: label, onclick: e => step(key, e.shiftKey) }, icon(glyph));
			}),
			h('button', { type: 'button', class: 'btn', text: t('core.cancel'), onclick: () => finish(false) }),
			h('button', { type: 'button', class: 'btn btn-primary', text: t('wm.done'), onclick: () => finish(true) })));
		el.addEventListener('focusout', e => {
			if (now?.el === el && e.relatedTarget && !el.contains(e.relatedTarget)) finish(true, { focus: false });
		});
		document.body.append(el);
		/* Always in the same place, so one button can be clicked again and again while the window moves */
		const ws = wm.workspace.getBoundingClientRect();
		el.style.left = `${Math.max(6, ws.left + (ws.width - el.offsetWidth) / 2)}px`;
		el.style.top = `${Math.max(6, ws.top + wm.area().h - el.offsetHeight - 8)}px`;
		now = { win, mode, el, before, moved: false };
		el.focus({ preventScroll: true });
		return true;
	}

	/* While it is open, the arrows, Enter and Esc belong to it (window capture: before any shortcut) */
	const held = heldKeys();
	addEventListener('keydown', e => {
		if (held(e.key, e.repeat, !!now) && !(now && e.target.closest?.('.arrange .tilemenu-btn'))) {
			e.preventDefault();
			e.stopImmediatePropagation();
			return;
		}
		if (!now || e.ctrlKey || e.altKey || e.metaKey) return;
		if (Object.hasOwn(DIRS, e.key)) step(e.key, e.shiftKey, !e.repeat);
		else if (e.key === 'Escape') finish(false);
		else if (e.key === 'Enter' && !e.target.closest?.('button')) finish(true);
		else return;
		e.preventDefault();
		e.stopImmediatePropagation();
	}, true);

	const keep = () => finish(true, { focus: false });
	document.addEventListener('pointerdown', e => { if (now && !now.el.contains(e.target)) keep(); }, true);
	addEventListener('blur', keep);
	addEventListener('resize', keep);
	on('env:compact', keep);
	on('lang:change', keep);
	on('popovers:close', ({ except } = {}) => { if (except !== 'arrange') keep(); });
	on('window:focus', ({ win }) => { if (now && win !== now.win) keep(); });
	on('window:minimize', ({ win, min }) => { if (min && win === now?.win) keep(); });
	on('window:close', ({ win }) => { if (win === now?.win) keep(); });

	return Object.freeze({
		move: win => start('move', win),
		resize: win => start('resize', win),
		close: keep,
		isOpen: () => !!now
	});
}
