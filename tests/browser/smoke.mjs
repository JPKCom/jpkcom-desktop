/* JPKCom Desktop — browser scenario: the desktop starts, every app opens and closes — © Jean Pierre Kolb — MIT License

   Runs in a real browser, not with npm test:
     node tools/browser-check.mjs --base /desktop/ --lang en-GB --scenario tests/browser/smoke.mjs [--mobile]
   tools/browser-check.mjs itself fails on console errors, page errors, CSP violations and failed requests.
   The apps come from the running desktop, so this works for any site. Left out: links (they open a tab), and
   pages and web apps whose address lies outside the installation folder — another server, or a page of the
   website around the desktop: this check serves only the files of this repository. The latter are only told
   apart in a sub-folder, hence --base (at the web root everything lies inside). */

/** The id of every app that opens a window here — hidden ones too, an alias only through its target.
    Runs in the page (tests/browser-check.test.mjs calls it with a small stand-in) */
export const apps = D => {
	const outside = a => {
		const url = ['page', 'web'].includes(a.kind) && D.apps.url(a);
		return !!url && !D.router.resolveUrl(url)?.href.startsWith(D.env.root);
	};
	return D.apps.list({ hidden: true })
		.filter(a => !a.alias && a.kind !== 'link' && a.kind !== 'launcher' && !outside(a))
		.map(a => a.id);
};

/** Opens one app and closes it with its own button → what went wrong, or null */
const openAndClose = async (D, id) => {
	const find = () => D.wm.list().find(w => w.app.id === id);
	if (!D.launch(id)) return 'did not open';
	const win = find();
	if (!win) return 'has no window';
	const late = new Promise(done => setTimeout(done, 8000, 'late'));
	const ready = await Promise.race([win.ready, late]);
	if (ready !== true) return ready === 'late' ? 'its content did not come within 8 s' : 'its content could not be built';
	const { width, height } = win.el.getBoundingClientRect();
	if (width < 100 || height < 100) return `its window measures ${Math.round(width)} × ${Math.round(height)} px`;
	win.el.querySelector('.wc-close').click();
	for (let i = 0; i < 40 && (find() || win.el.isConnected); i++) await new Promise(done => setTimeout(done, 50));
	return find() || win.el.isConnected ? 'did not close' : null;
};

export default async ({ desk, assert }) => {
	const ids = await desk(apps);
	assert(ids.length > 0, `${ids.length} apps with a window`);
	const bad = [];
	for (const id of ids) {
		const problem = await desk(openAndClose, id).catch(e => e.message.split('\n')[0]);
		if (problem) bad.push(`${id}: ${problem}`);
	}
	assert(!bad.length, `every app opens and closes${bad.length ? ` — ${bad.join('; ')}` : ''}`);
	assert(!(await desk(D => D.windows())).length, 'no window is left');

	if (await desk(D => !!D.launcher)) {
		await desk(D => D.launcher.open());
		const open = await desk(D => D.launcher.isOpen());
		await desk(D => D.launcher.close());
		assert(open && !await desk(D => D.launcher.isOpen()), 'All apps opens and closes');
	}
};
