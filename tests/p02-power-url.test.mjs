/* JPKCom Desktop — tests for a shut down that leads to an address (config.power.shutdownUrl) — © Jean Pierre Kolb — MIT License

   A file of its own: the configuration is read once, when src/core/config.js loads. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onPage, foreignQuestion } from './power-page.mjs';

globalThis.DESKTOP_CONFIG = { power: { shutdownUrl: 'https://example.com/bye' } };
const { shutdown, isOff } = await import('../src/shell/power.js');

test('power: a shut down that leads to an address has the way back too', t => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const urls = [];
	onPage({ go: (win, url) => { urls.push(url); foreignQuestion(win); } }, ({ buttons, click }) => {
		shutdown();
		for (const ms of [900, 3000, 1000]) t.mock.timers.tick(ms);
		assert.deepEqual(urls, ['https://example.com/bye']);
		assert.equal(buttons.length, 1);
		click(buttons[0]);
		assert.equal(isOff(), false);
	});
});
