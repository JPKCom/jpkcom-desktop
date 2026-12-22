/* JPKCom Desktop — window manager strings: English (reference locale) — © Jean Pierre Kolb — MIT License

   Namespace 'wm': window controls, layouts, the Window menu, the overview.
   Used as t('wm.<key>'). */
export default {
	/* Window controls */
	close: 'Close',
	minimize: 'Minimise to Dock',
	zoom: 'Zoom',

	/* Layouts */
	tileLeft: 'Move to left half',
	tileRight: 'Move to right half',
	tileBoth: 'Tile side by side',
	tileMenu: 'Arrange window',

	/* Move and resize without dragging: menu items, then the bar they open. *Name: its title; *Hint: how the
	   keys work; the labels of its four direction buttons (shorter/taller: the height); position and size are
	   spoken after every step (pixels in the desktop), restored after Cancel or Esc */
	move: 'Move …',
	resize: 'Resize …',
	moveName: 'Move {name}',
	resizeName: 'Resize {name}',
	moveHint: 'Arrow keys move the window, with Shift in small steps. Enter keeps the position, Esc puts it back.',
	resizeHint: 'Arrow keys change the size, with Shift in small steps. Enter keeps the size, Esc puts it back.',
	moveLeft: 'Move left',
	moveRight: 'Move right',
	moveUp: 'Move up',
	moveDown: 'Move down',
	narrower: 'Narrower',
	wider: 'Wider',
	shorter: 'Shorter',
	taller: 'Taller',
	done: 'Done',
	position: 'Left edge {x}, top edge {y}',
	size: 'Width {w}, height {h}',
	restored: 'Window put back',

	/* Window menu */
	window: 'Window',
	closeAll: 'Close all windows',
	closeOthers: 'Close other windows',
	showAll: 'Show all windows',
	nextWindow: 'Next window',
	noWindows: 'No open windows',
	quit: 'Quit {name}',

	/* Overview: the screen reader hint when it opens (its name in menus and shortcut lists: shell.scOverview, wm.showAll) */
	overviewHint: {
		one: 'Window overview: {n} window. Arrow keys select, Enter opens, Esc closes.',
		other: 'Window overview: {n} windows. Arrow keys select, Enter opens, Esc closes.'
	},

	/* Session: the windows come back on the next visit (settings switch, storage labels) */
	restoreWins: 'Reopen windows on next visit',
	sessionLabel: 'Remembered windows',

	/* Browser tab title while a window is active */
	docTitle: '{name} — {brand}'
};
