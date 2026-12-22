/* JPKCom Desktop — tests: the browser check leaves no server behind when it cannot run — © Jean Pierre Kolb — MIT License

   No browser starts here: tools/browser-check.mjs gets an empty browser folder, a scenario that never
   finishes loading, or arguments its server refuses. A server it started is found in the process list by
   the path of a file that only this test passes to it (--serve-args --extra). */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const skip = process.platform === 'win32' ? 'needs ps' : !existsSync(join(PROJECT, 'node_modules/playwright-core')) ? 'needs npm ci' : false;

/** Runs the check with a marked server (args may name a server of their own: the first --serve-args counts) → { code, out, servers: the command lines of that server still running } */
async function check(dir, args, onReady = null) {
	const marker = join(dir, 'marker.txt');
	writeFileSync(marker, 'x');
	const child = spawn(process.execPath, ['tools/browser-check.mjs', ...args, `--serve-args=--extra site/marker.txt=${marker}`], {
		cwd: PROJECT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: join(dir, 'no-browsers') }
	});
	let out = '';
	for (const s of [child.stdout, child.stderr]) {
		s.on('data', d => {
			out += d;
			if (onReady && out.includes('scenario waits')) {
				onReady(child, () => servers(marker));
				onReady = null;
			}
		});
	}
	const code = await new Promise(ok => child.on('close', ok));
	await new Promise(ok => setTimeout(ok, 300));   // a server that was told to stop is gone by now
	const left = servers(marker);
	for (const { pid } of left) process.kill(pid);
	return { code, out, left };
}
const servers = marker => spawnSync('ps', ['-eo', 'pid,args', '-ww'], { encoding: 'utf8' }).stdout.split('\n')
	.filter(l => l.includes('serve.mjs') && l.includes(`=${marker}`) && !l.includes('browser-check.mjs'))
	.map(l => ({ pid: Number(l.trim().split(/\s+/)[0]), line: l.trim() }));

const inTemp = async fn => {
	const dir = mkdtempSync(join(tmpdir(), 'browser-check-'));
	try {
		await fn(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
};

test('browser-check.mjs: no browser installed — says which command installs it, no stack trace, no server left', { skip }, () => inTemp(async dir => {
	const r = await check(dir, []);
	assert.equal(r.code, 1);
	assert.match(r.out, /npm run browsers/);
	assert.doesNotMatch(r.out, /\n\s+at /, 'no stack trace');
	assert.deepEqual(r.left, []);
}));

test('browser-check.mjs: stopped with a signal — its server stops too', { skip }, () => inTemp(async dir => {
	const scenario = join(dir, 'waits.mjs');
	writeFileSync(scenario, "console.log('scenario waits');\nsetInterval(() => {}, 1000);\nawait new Promise(() => {});\n");
	for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
		let running = [];
		const r = await check(dir, ['--scenario', scenario], (child, now) => {
			running = now();
			child.kill(signal);
		});
		assert.equal(running.length, 1, 'the server was running');
		assert.equal(r.code, code, signal);
		assert.deepEqual(r.left, [], signal);
	}
}));

test('browser-check.mjs: a server that does not start is one message', { skip }, () => inTemp(async dir => {
	const r = await check(dir, ['--serve-args=--extra nothing']);
	assert.equal(r.code, 1);
	assert.match(r.out, /harness: serve\.mjs exited \(1\)/);
	assert.doesNotMatch(r.out, /\n\s+at /, 'no stack trace');
}));

test('smoke scenario: opens what this installation can answer for — no page or web app outside its folder', async () => {
	const { apps } = await import('./browser/smoke.mjs');
	const url = path => ({ url: path });
	const list = [
		{ id: 'notes', kind: 'app' }, { id: 'notes2', kind: 'app', alias: 'notes' }, { id: 'repo', kind: 'link', ...url('https://example.org/desk/') },
		{ id: 'privacy', kind: 'page', ...url('site/content/en/privacy.html') }, { id: 'imprint', kind: 'page', ...url('/imprint/') },
		{ id: 'near', kind: 'page', ...url('/desktop2/') }, { id: 'tool', kind: 'web', ...url('site/tool/') },
		{ id: 'shop', kind: 'web', ...url('/shop/') }, { id: 'other', kind: 'web', ...url('https://other.example/desktop/') }, { id: 'bare', kind: 'web' }
	];
	const root = 'https://example.org/desktop/';
	const desk = { env: { root }, apps: { list: () => list, url: a => a.url }, router: { resolveUrl: (raw, base = root) => new URL(raw, base) } };
	assert.deepEqual(apps(desk), ['notes', 'privacy', 'tool', 'bare']);
});
