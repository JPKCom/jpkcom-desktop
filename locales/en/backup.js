/* JPKCom Desktop — backup strings: English (reference locale) — © Jean Pierre Kolb — MIT License

   Namespace 'backup' (src/panels/backup.js). */
export default {
	appName: 'Backup',
	title: 'Back up and restore',
	intro: 'The data of the apps and your settings live in this browser only. A backup is a JSON file you can keep or restore in another browser.',
	now: 'On this desktop',
	entries: { one: '{n} entry', other: '{n} entries' },
	custom: 'customised',
	kept: 'not included, stays as it is',
	download: 'Download backup',
	downloaded: 'Backup downloaded',
	import: 'Restore a backup …',
	from: 'Backup of {when}',
	warn: 'Restoring replaces this data on the desktop with the state of the backup. The desktop then restarts and open windows close.',
	apply: 'Restore and restart',
	unknown: { one: 'One entry this desktop does not know is left out.', other: '{n} entries this desktop does not know are left out.' },
	tooBig: 'The file is larger than {size}.',
	invalid: 'This is not a valid {name} backup.',
	full: 'Not enough browser storage — the backup was not restored, nothing has changed.',
	overLimit: 'This backup is too large to restore here',
	overLimitText: 'The file was saved. It has {size}, this desktop accepts {max} at most — do not delete your data here relying on it.'
};
