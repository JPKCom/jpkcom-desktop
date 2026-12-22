/* JPKCom Desktop — browser scenario: the way back after "Stay" when a page in a web window asks — © Jean Pierre Kolb — MIT License

   Runs in a real browser, not with npm test:
     node tools/browser-check.mjs --base /desktop/ --lang en-GB --scenario tests/browser/power.mjs
   Restart and switching on again leave the page. A page in a web window that holds unsaved text makes the
   browser ask, unseen by the desktop. Whoever stays needs a way back to that text. */

export default async ({ page, desk, log, assert }) => {
	let asked = 0;
	page.on('dialog', d => { asked++; return d.dismiss(); });   // "Stay"
	const id = await desk(D => {
		const app = D.apps.list({ hidden: true }).find(a => a.kind === 'web' && D.router.resolveUrl(D.apps.url(a))?.href.startsWith(D.env.root));
		if (app) D.launch(app.id);
		return app?.id ?? null;
	});
	if (!id) {
		log('this site has no web app of its own: nothing to check');
		return;
	}
	const frame = page.locator('.win iframe').first();
	await frame.waitFor();
	const inner = await (await frame.elementHandle()).contentFrame();
	await inner.waitForLoadState();
	const hasText = () => inner.evaluate(() => document.querySelector('#unsaved')?.value ?? null);
	await inner.evaluate(() => {
		const area = document.createElement('textarea');
		area.id = 'unsaved';
		document.body.prepend(area);
		addEventListener('beforeunload', e => { if (area.value) e.preventDefault(); });
	});
	/* A window that is still opening takes the focus once more: type until the text is in and the focus stays */
	const typed = async () => await hasText() === 'unsaved text' && await frame.evaluate(f => f === document.activeElement);
	for (let i = 0; i < 30 && !await typed(); i++) {
		await inner.locator('#unsaved').fill('');
		await inner.locator('#unsaved').click();
		await page.keyboard.type('unsaved text');
		await page.waitForTimeout(150);
	}
	assert(await typed(), 'the page in the window holds unsaved text');

	/* Something the page sends while the user stays: it must get through */
	let answer;
	await page.route('**/upload-under-way', async route => {
		await new Promise(ok => { answer = ok; });
		await route.fulfill({ body: 'ok' });
	});
	await inner.evaluate(() => {
		window.upload = 'under way';
		fetch('upload-under-way', { method: 'POST', body: 'x' }).then(() => { window.upload = 'done'; }, e => { window.upload = String(e); });
	});

	const back = page.locator('.boot .power-back');
	const state = () => page.evaluate(() => ({
		off: window.JPKDesk.power.isOff(), screens: document.querySelectorAll('.boot').length, inert: document.querySelectorAll('body > [inert]').length
	}));
	const isBack = async what => {
		const s = await state();
		assert(!s.off && !s.screens && !s.inert, `${what}: the desktop is in use again ${JSON.stringify(s)}`);
		assert(await hasText() === 'unsaved text', `${what}: the text is still there`);
	};

	await desk(D => { D.power.restart(); });
	await back.waitFor({ timeout: 10000 });
	assert(asked === 1, 'restart: the browser asked once');
	assert(await back.evaluate(b => b === document.activeElement), 'restart: the button has the focus');
	const box = await page.evaluate(() => {
		const el = document.querySelector('.boot');
		return { role: el.getAttribute('role'), name: el.getAttribute('aria-label'), hidden: el.getAttribute('aria-hidden') };
	});
	assert(box.role === 'dialog' && box.name && box.hidden === null && (await state()).inert > 0, `restart: a dialog with a name, the rest is inert ${JSON.stringify(box)}`);
	await page.keyboard.press('Enter');
	await isBack('restart');
	assert(await frame.evaluate(f => f === document.activeElement), 'restart: the focus is in the window again');
	await page.waitForTimeout(300);
	assert(await inner.evaluate(() => window.upload) === 'under way', `restart: the upload goes on (${await inner.evaluate(() => window.upload)})`);
	answer();
	await inner.waitForFunction(() => window.upload === 'done');
	await inner.locator('#unsaved').click();
	await page.keyboard.type('!');
	assert(await hasText() === 'unsaved text!' || await hasText() === '!unsaved text', 'restart: typing goes on');
	await inner.evaluate(() => { document.querySelector('#unsaved').value = 'unsaved text'; });

	await desk(D => { D.power.shutdown(); });
	await page.locator('.power-on').click({ noWaitAfter: true });
	await back.waitFor({ timeout: 10000 });
	const size = page.viewportSize();
	for (const [width, height] of [[568, 232], [320, 200]]) {
		await page.setViewportSize({ width, height });
		const seen = await page.evaluate(() => [...document.querySelectorAll('.power-on, .power-back')].map(b => {
			const r = b.getBoundingClientRect();
			return r.top >= 0 && r.bottom <= innerHeight && r.height >= 44;
		}));
		assert(seen.length === 2 && seen.every(Boolean), `both buttons fit into ${width}x${height}`);
	}
	await page.setViewportSize(size);
	assert(asked === 2, 'switched on again: the browser asked once more');
	await back.click();
	await isBack('switched off and on');

	/* Nobody asks: the page goes, and no button shows up before */
	await inner.evaluate(() => { document.querySelector('#unsaved').value = ''; });
	await page.evaluate(() => { window.before = true; });
	await desk(D => { D.power.restart(); });
	await page.waitForFunction(() => !window.before && window.JPKDesk?.power && !document.querySelector('.boot'), null, { timeout: 20000 });
	assert(asked === 2, 'a restart without a question goes through');
	/* The window is back as well: let its page arrive before the browser closes */
	await page.waitForLoadState('networkidle');
};
