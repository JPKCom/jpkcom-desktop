/* JPKCom Desktop — test helper: the page around the restart and shut-down screens — © Jean Pierre Kolb — MIT License */

/** Runs fn with the few parts of a page that the dark screens touch. reload(win): what location.reload() does */
export function onPage({ reload, media = [], frames = [], navigation, activeElement = null, go = () => {} }, fn) {
	const node = (tag = 'div') => Object.assign(new EventTarget(), {
		tagName: tag.toUpperCase(), style: { setProperty() {} }, dataset: {}, attrs: {}, cls: new Set(), kids: [], gone: false,
		classList: { add() {}, remove() {} },
		setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, hasAttribute(k) { return k in this.attrs; },
		append(...els) { this.kids.push(...els); }, focus() {}, remove() { this.gone = true; }
	});
	const buttons = [];
	const screens = [];
	const win = new EventTarget();
	const calls = { stop: 0 };
	const stand = {
		HTMLElement: class {}, MutationObserver: class { observe() {} disconnect() {} },
		requestAnimationFrame: () => 0, stop: () => { calls.stop++; },
		addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win),
		navigation, location: { reload: () => reload(win), set href(url) { go(win, url); } },
		document: {
			querySelectorAll: sel => (sel === 'iframe' ? frames : media),
			activeElement, body: { children: [], append(el) { screens.push(el); }, prepend() {} }, documentElement: node(), querySelector: () => null, createComment: node,
			createElement: tag => {
				const el = node(tag);
				if (tag === 'button') buttons.push(el);
				return el;
			},
			createElementNS: (ns, tag) => node(tag)
		}
	};
	const saved = Object.keys(stand).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
	for (const [k, value] of Object.entries(stand)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
	try {
		fn({ buttons, screens, calls, click: b => b.dispatchEvent(new Event('click')) });
	} finally {
		for (const [k, d] of saved) {
			if (d) Object.defineProperty(globalThis, k, d);
			else delete globalThis[k];
		}
	}
}
/* returnValue is a string on a browser's BeforeUnloadEvent; the plain Event of Node.js has a boolean getter */
const beforeUnload = (win, returnValue) => win.dispatchEvent(Object.defineProperty(new Event('beforeunload', { cancelable: true }), 'returnValue', { value: returnValue }));
/* A listener of the desktop's own page makes the browser ask, the user stays */
export const ownQuestion = win => beforeUnload(win, 'x');
/* A page in a web window asks: here the event passes without a trace */
export const foreignQuestion = win => beforeUnload(win, '');
