/* JPKCom Desktop — tests: calendar ISO weeks, month grid, first weekday — © Jean Pierre Kolb — MIT License */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isoWeek, monthGrid, columnDay, resolveFirstDay, shiftMonth, ymd, sampleDay, isoDay, sameDay, weekdayStyle, gridCalendar } from '../src/modules/calendar/core.js';

test('ISO 8601 week numbers at year boundaries', () => {
	assert.equal(isoWeek(new Date(2026, 0, 1)), 1);    // Thursday
	assert.equal(isoWeek(new Date(2027, 0, 1)), 53);   // Friday: still week 53 of 2026
	assert.equal(isoWeek(new Date(2024, 11, 30)), 1);  // Monday: week 1 of 2025
	assert.equal(isoWeek(new Date(2021, 0, 3)), 53);   // Sunday
	assert.equal(isoWeek(new Date(2026, 9, 6)), 41);
});

test('month grid: six rows of seven, starting on the first weekday', () => {
	const rows = monthGrid(2026, 9, 1); // October 2026, Monday first
	assert.equal(rows.length, 6);
	assert.ok(rows.every(r => r.days.length === 7));
	assert.equal(ymd(rows[0].days[0]), '2026-09-28');
	assert.equal(rows[0].week, 40);
	assert.ok(rows.every(r => isoDay(r.days[0]) === 1));

	const sunday = monthGrid(2026, 9, 7);
	assert.equal(ymd(sunday[0].days[0]), '2026-09-27');
	assert.equal(sunday[0].week, 40);   // the week of the row's Monday
	assert.ok(sunday.every(r => isoDay(r.days[0]) === 7));

	/* A month that starts on the first weekday starts in the first cell */
	assert.equal(ymd(monthGrid(2026, 5, 1)[0].days[0]), '2026-06-01');
});

test('columns, first day, paging', () => {
	assert.deepEqual(Array.from({ length: 7 }, (_, i) => columnDay(i, 1)), [1, 2, 3, 4, 5, 6, 7]);
	assert.deepEqual(Array.from({ length: 7 }, (_, i) => columnDay(i, 7)), [7, 1, 2, 3, 4, 5, 6]);
	assert.equal(resolveFirstDay('auto', { firstDay: 7 }), 7);
	assert.equal(resolveFirstDay(3, { firstDay: 7 }), 3);
	assert.equal(resolveFirstDay('auto', null), 1);
	assert.equal(resolveFirstDay(9, { firstDay: 0 }), 1);
	assert.deepEqual(shiftMonth({ y: 2026, m: 11 }, 1), { y: 2027, m: 0 });
	assert.deepEqual(shiftMonth({ y: 2026, m: 0 }, -1), { y: 2025, m: 11 });
	assert.equal(isoDay(sampleDay(1)), 1);
	assert.equal(isoDay(sampleDay(7)), 7);
	assert.ok(sameDay(new Date(2026, 1, 3, 23), new Date(2026, 1, 3, 1)));
});

test('weekday heads: the narrow form for the whole row when a short name does not fit', () => {
	const names = (locale, weekday = 'short') => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday }).format(sampleDay(i + 1)));
	for (const l of ['en-GB', 'de-DE', 'fr-FR', 'pt-BR', 'ja-JP', 'hi-IN', 'km-KH']) assert.equal(weekdayStyle(names(l)), 'short', l);
	for (const l of ['ar-EG', 'fa-IR', 'th-TH', 'pt-PT', 'he-IL', 'sw-KE']) assert.equal(weekdayStyle(names(l)), 'narrow', l);
	assert.equal(weekdayStyle(['Mon.', 'Tues.']), 'short', 'the dot is not shown and does not count');
	assert.equal(weekdayStyle(['Mon', 'Wednes']), 'narrow', 'one long name is enough');
});

test('dates beside the month grid: a calendar with other months gives way to the Gregorian one', () => {
	for (const l of ['en-GB', 'de-DE', 'ar-EG', 'he-IL', 'ja-JP', 'th-TH', 'ja-JP-u-ca-japanese', 'zh-TW-u-ca-roc']) assert.equal(gridCalendar(l), null, l);
	for (const l of ['fa-IR', 'ar-SA-u-ca-islamic-umalqura', 'he-IL-u-ca-hebrew']) assert.equal(gridCalendar(l), 'gregory', l);
	assert.equal(gridCalendar('not a tag'), null);
});
