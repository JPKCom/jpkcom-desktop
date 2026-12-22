/* JPKCom Desktop — theme, accent and site colours before the first paint — © Jean Pierre Kolb — MIT License

   A classic script in <head>, right after site/config.js and the core CSS:
   the CSP allows no inline script, and a module would run too late — a
   reload in the light theme must never flash dark. It only reads
   window.DESKTOP_CONFIG, localStorage ('<namespace>-theme', '-accent',
   '-wallpaper') and sessionStorage ('<namespace>-booted');
   the settings panel owns these values afterwards and follows the system
   while "auto" is chosen.

   Sets on <html>:
     data-theme      'dark' | 'light'  (resolved; 'auto' follows prefers-color-scheme)
     data-wc         'left' | 'right'  window controls side
     data-wc-style   'classic' | 'minimal'
     --accent, --on-accent             the chosen accent and the text colour on it
     --accent-<id>, --t-<id>           accents and tints added or changed in the config
     --wallpaper-from, --wallpaper-to  the stored colour/gradient wallpaper, else the default
                                       one (body background until the panels paint #wallpaper)
     data-wp-dir     'glow' | 'down' | 'diag' | 'radial'  its gradient direction (base.css)
     data-wp-tone    'light' | 'dark'  how bright the wallpaper is under the menu bar — 'light'
                     gives the bar a darker glass (tokens.css). Rule (the wallpaper panel applies
                     the same one when the wallpaper changes): a colour is light when its relative
                     luminance is above 0.4; a gradient when its top colour (from) or the mean of
                     both is; an image or motif when its config entry says tone: 'light'
     --anim          config.ui.animMs — window transitions use it from the first frame
     data-boot       'pending' while the boot screen will come (a plain cover until the
                     power module of the shell shows the real one; main.js removes it otherwise)

   And in <head>: meta theme-color = brand.themeColor, apple-mobile-web-app-title =
   brand.shortName (the static values in index.html cover pages without JavaScript).

   Built-in accent ids must match src/css/tokens.css and src/core/config.js.

   The second part is the safety net of the start: a notice with a reload button when the
   desktop cannot start (html .boot-notice, src/css/base.css). It lives here because this file
   needs none of the others. */

(() => {
	try {
		const cfg = window.DESKTOP_CONFIG && typeof window.DESKTOP_CONFIG === 'object' ? window.DESKTOP_CONFIG : {};
		const theme = cfg.theme && typeof cfg.theme === 'object' ? cfg.theme : {};
		const ns = typeof cfg.namespace === 'string' && /^[a-z][a-z0-9-]{0,23}$/.test(cfg.namespace) ? cfg.namespace : 'jpkdesk';
		const root = document.documentElement;
		const HEX = /^#[0-9a-f]{6}$/i;
		const ID = /^[a-z][a-z0-9-]{0,31}$/;
		const read = k => {
			try {
				return localStorage.getItem(`${ns}-${k}`);
			} catch {
				return null;
			}
		};

		/* The text colour on an accent: white or black, whichever contrasts more
		   (the same rule as onAccent() in src/panels/pure.js) */
		const luminance = hex => {
			const lin = c => {
				const x = parseInt(c, 16) / 255;
				return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
			};
			return 0.2126 * lin(hex.slice(1, 3)) + 0.7152 * lin(hex.slice(3, 5)) + 0.0722 * lin(hex.slice(5, 7));
		};
		const onAccent = hex => {
			const lum = luminance(hex);
			return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.05 ? '#fff' : '#000';
		};

		/* Site colours: accents and tints added or changed in the config */
		const accents = new Set(['blue', 'violet', 'pink', 'orange', 'green', 'teal', 'graphite']);
		const siteHex = new Map(); // accent id → its hex from the config
		for (const [id, v] of Object.entries(theme.accents && typeof theme.accents === 'object' ? theme.accents : {})) {
			if (!ID.test(id)) continue;
			if (v === null) accents.delete(id);
			else if (HEX.test(v)) {
				root.style.setProperty(`--accent-${id}`, v);
				accents.add(id);
				siteHex.set(id, v);
			}
		}
		for (const [id, v] of Object.entries(theme.tints && typeof theme.tints === 'object' ? theme.tints : {})) {
			if (ID.test(id) && Array.isArray(v) && v.length === 2 && HEX.test(v[0]) && HEX.test(v[1])) {
				root.style.setProperty(`--t-${id}`, `${v[0]}, ${v[1]}`);
			}
		}

		/* Theme: stored choice, else the configured default */
		const MODES = ['dark', 'light', 'auto'];
		const stored = read('theme');
		const mode = MODES.includes(stored) ? stored : MODES.includes(theme.default) ? theme.default : 'dark';
		const light = mode === 'light' || (mode === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
		root.dataset.theme = light ? 'light' : 'dark';

		/* Accent: a known id or (if allowed) a custom #rrggbb with a readable text colour on it */
		const custom = theme.allowCustomAccent !== false;
		const valid = v => (typeof v === 'string' && accents.has(v)) || (custom && HEX.test(v ?? ''));
		const pick = [read('accent'), theme.accent, 'blue'].find(valid) ?? 'blue';
		if (HEX.test(pick)) {
			root.style.setProperty('--accent', pick);
			root.style.setProperty('--on-accent', onAccent(pick));
		} else {
			if (pick !== 'blue') root.style.setProperty('--accent', `var(--accent-${pick})`);
			/* a site accent may need black text; built-in accents keep the token default (white) */
			if (siteHex.has(pick)) root.style.setProperty('--on-accent', onAccent(siteHex.get(pick)));
		}

		/* Window controls */
		const wc = theme.windowControls && typeof theme.windowControls === 'object' ? theme.windowControls : {};
		root.dataset.wc = wc.side === 'right' ? 'right' : 'left';
		root.dataset.wcStyle = wc.style === 'minimal' ? 'minimal' : 'classic';

		/* Wallpaper as the page background until the panels paint #wallpaper: a stored colour or
		   gradient (motifs and images only exist once their module runs), else the default */
		const DIRS = ['glow', 'down', 'diag', 'radial'];
		let mine = null;
		try {
			mine = JSON.parse(read('wallpaper') ?? 'null');
		} catch {
			mine = null;
		}
		const ownGradient = mine && typeof mine === 'object' && mine.type === 'gradient'
			&& HEX.test(mine.from ?? '') && HEX.test(mine.to ?? '') && DIRS.includes(mine.dir);
		const ownColor = mine && typeof mine === 'object' && mine.type === 'color' && HEX.test(mine.color ?? '');
		const wpCfg = cfg.wallpaper && typeof cfg.wallpaper === 'object' ? cfg.wallpaper : {};
		const wp = ownGradient || ownColor ? mine : wpCfg.default;
		const LIGHT = 0.4;
		let tone = 'dark';
		if (wp && wp.type === 'gradient' && HEX.test(wp.from) && HEX.test(wp.to)) {
			root.style.setProperty('--wallpaper-from', wp.from);
			root.style.setProperty('--wallpaper-to', wp.to);
			if (DIRS.includes(wp.dir)) root.dataset.wpDir = wp.dir;
			const top = luminance(wp.from);
			if (top > LIGHT || (top + luminance(wp.to)) / 2 > LIGHT) tone = 'light';
		} else if (wp && wp.type === 'color' && HEX.test(wp.color)) {
			root.style.setProperty('--wallpaper-from', wp.color);
			root.style.setProperty('--wallpaper-to', wp.color);
			if (luminance(wp.color) > LIGHT) tone = 'light';
		}
		/* An image or motif (stored or the default): its config entry may say tone: 'light' */
		const shown = mine && typeof mine === 'object' && (mine.type === 'image' || mine.type === 'svg') ? mine : wp;
		const kind = shown && typeof shown === 'object' ? { image: 'images', svg: 'motifs' }[shown.type] : null;
		if (kind) {
			const entry = Array.isArray(wpCfg[kind]) ? wpCfg[kind].find(e => e && typeof e === 'object' && e.id === shown.id) : null;
			tone = entry?.tone === 'light' ? 'light' : 'dark';
		}
		root.dataset.wpTone = tone;

		/* Motion: the duration of window transitions (tokens.css: --dur follows --anim) */
		const ui = cfg.ui && typeof cfg.ui === 'object' ? cfg.ui : {};
		if (Number.isInteger(ui.animMs) && ui.animMs >= 0) root.style.setProperty('--anim', `${ui.animMs}ms`);

		/* Boot screen once per browser session: cover the page until it is shown (no empty desktop flash) */
		const boot = cfg.boot && typeof cfg.boot === 'object' ? cfg.boot : {};
		let booted = null;
		try {
			booted = sessionStorage.getItem(`${ns}-booted`);
		} catch { /* no session storage: no boot screen either */
			booted = '1';
		}
		if (boot.enabled !== false && !booted && !matchMedia('(prefers-reduced-motion: reduce)').matches) root.dataset.boot = 'pending';

		/* Browser UI colour and the home-screen name (Safari reads it when the page is added) */
		const brand = cfg.brand && typeof cfg.brand === 'object' ? cfg.brand : {};
		if (HEX.test(brand.themeColor ?? '')) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', brand.themeColor);
		if (typeof brand.shortName === 'string' && brand.shortName.trim() && brand.shortName.length <= 40) {
			document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', brand.shortName.trim());
		}
	} catch {
		/* storage or config unavailable: the CSS defaults apply */
	}
})();

/* The start did not get through: a boot file that does not load leaves a page without a word — covered
   or, with reduced motion and on a second load, just empty. main.js tells how far it came (window event
   'desk-start'); this part shows
     - at once "could not start" when a file of its import graph fails (error event at its script
       element), when it reports a failure, or when the page has loaded and it could not run (a script
       error: the 'load' event waits for module scripts, so a slow connection never gets here early);
     - "still loading" when nothing at all arrived for QUIET_MS. Every file that arrives starts the wait
       again, so a slow start that moves on shows nothing.
   A start that succeeds after all removes the notice.
   A browser older than the style sheets need (docs/deploy.md §2 "Supported browsers") starts, but shows a
   half-styled desktop: then a notice says so once the desktop is there, and the visitor may go on.
   The texts are here because the i18n files are among what may be missing: the two languages the
   project ships, English for every other one. */
(() => {
	const QUIET_MS = 30000;
	const TEXTS = {
		en: {
			failed: ['The desktop could not start.', 'Please check your connection and reload the page.'],
			slow: ['The desktop is still loading.', 'This takes longer than usual. If nothing changes, reload the page.'],
			old: ['This browser is too old for this desktop.', 'Some things may look wrong or not work. Please update the browser if you can.'],
			failedOld: ['The desktop could not start.', 'This browser is too old for this desktop. Please update it.'],
			reload: 'Reload',
			goOn: 'Continue anyway'
		},
		de: {
			failed: ['Der Desktop konnte nicht starten.', 'Bitte prüfe deine Verbindung und lade die Seite neu.'],
			slow: ['Der Desktop lädt noch.', 'Das dauert länger als üblich. Wenn sich nichts ändert, lade die Seite neu.'],
			old: ['Dieser Browser ist zu alt für diesen Desktop.', 'Manches sieht vielleicht falsch aus oder funktioniert nicht. Aktualisiere den Browser, wenn du kannst.'],
			failedOld: ['Der Desktop konnte nicht starten.', 'Dieser Browser ist zu alt für diesen Desktop. Bitte aktualisiere ihn.'],
			reload: 'Neu laden',
			goOn: 'Trotzdem weiter'
		}
	};
	let running = false;   // main.js has run
	let failed = false;
	let notice = null;
	let quiet = null;      // the timer of "still loading"
	let arrivals = null;
	let started = false;

	/* The two youngest things the style sheets use without a fallback, asked of the browser itself and not
	   of its name: a nested rule that begins with an element name (a browser with the first form of nesting
	   drops it and knows '&' all the same) and :has() */
	const tooOld = () => {
		try {
			const sheet = new CSSStyleSheet();
			sheet.replaceSync('a { b { color: red } }');
			return !sheet.cssRules[0].cssRules.length || !CSS.supports('selector(:has(a))');
		} catch {
			return true;
		}
	};

	/* The language the desktop would start in — the order of detect() in src/core/i18n.js: ?lang=, the stored
	   choice, the browser's languages, the default — as far as there is a text for it */
	const language = () => {
		try {
			const cfg = window.DESKTOP_CONFIG && typeof window.DESKTOP_CONFIG === 'object' ? window.DESKTOP_CONFIG : {};
			const ns = typeof cfg.namespace === 'string' && /^[a-z][a-z0-9-]{0,23}$/.test(cfg.namespace) ? cfg.namespace : 'jpkdesk';
			const offered = (Array.isArray(cfg.languages) ? cfg.languages : ['de', 'en']).filter(l => typeof l === 'string');
			const base = l => String(l).toLowerCase().split('-')[0];
			let stored = null;
			try {
				stored = localStorage.getItem(`${ns}-lang`);
			} catch { /* no storage: the browser's languages decide */ }
			const chosen = [new URLSearchParams(location.search).get('lang'), stored]
				.find(l => l && offered.some(o => o.toLowerCase() === l.toLowerCase()));
			const pick = chosen ?? (navigator.languages ?? []).find(l => offered.some(o => base(o) === base(l))) ?? cfg.defaultLang;
			return Object.hasOwn(TEXTS, base(pick)) ? base(pick) : 'en';
		} catch {
			return 'en';
		}
	};

	const hide = () => {
		notice?.remove();
		notice = null;
	};

	const show = kind => {
		if (!document.body) return addEventListener('DOMContentLoaded', () => show(kind), { once: true });
		hide();
		const lang = language();
		const make = (tag, className, text) => {
			const el = document.createElement(tag);
			el.className = className;
			if (text) el.textContent = text;
			return el;
		};
		notice = make('div', 'boot-notice');
		notice.lang = lang;
		notice.setAttribute('role', kind.startsWith('failed') ? 'alert' : 'status');
		const goOn = kind === 'old';
		const button = make('button', 'btn btn-primary', TEXTS[lang][goOn ? 'goOn' : 'reload']);
		button.type = 'button';
		button.addEventListener('click', goOn ? hide : () => location.reload());
		const [title, hint] = TEXTS[lang][kind];
		/* the region first, its content next: screen readers announce what changes inside it */
		document.body.prepend(notice);
		notice.append(make('p', 'boot-notice-title', title), make('p', 'boot-notice-text', hint), button);
	};

	const stopWaiting = () => {
		clearTimeout(quiet);
		arrivals?.disconnect();
		arrivals = null;
	};

	const fail = () => {
		if (failed) return;
		failed = true;
		stopWaiting();
		delete document.documentElement.dataset.boot;
		show(tooOld() ? 'failedOld' : 'failed');
	};

	const wait = () => {
		clearTimeout(quiet);
		if (notice) hide();
		quiet = setTimeout(show, QUIET_MS, 'slow');
	};

	const done = () => {
		if (started) return;
		started = true;
		stopWaiting();
		hide();
		removeEventListener('error', onError, true);
		if (tooOld()) show('old');
	};

	const onError = e => {
		const el = e.target;
		if (el instanceof HTMLScriptElement && el.type === 'module' && el.src.endsWith('/src/boot/main.js')) fail();
	};
	/* The page has loaded without a word from main.js: did it run? import() answers for the module the page
	   already has (one URL is one module, it never runs twice) and rejects when it could not run. While an
	   update is under way a main.js of another release may come with this file, one that does not report: it
	   runs, and there is nothing more to wait for or to say. */
	const onLoad = async () => {
		if (running || failed) return;
		try {
			await import(document.querySelector('script[type="module"][src$="src/boot/main.js"]').src);
			if (!running) done();
		} catch {
			fail();
		}
	};

	addEventListener('error', onError, true);
	addEventListener('load', onLoad, { once: true });
	addEventListener('desk-start', e => {
		running = true;
		if (e.detail === 'failed') fail();
		else if (e.detail === 'ready') done();
	});
	wait();
	try {
		arrivals = new PerformanceObserver(wait);
		arrivals.observe({ type: 'resource' });
	} catch { /* not supported: "still loading" may come early on a slow connection, and goes again */ }
})();
