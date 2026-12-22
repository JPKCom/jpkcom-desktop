/* JPKCom Desktop — backup: the desktop's settings and data as one JSON file — © Jean Pierre Kolb — MIT License

   What goes into a backup is not a hand-kept list: every module declares its
   stored keys in its descriptor (storage: { name: { backup, reset, validate,
   count, label } }) and the storage registry builds the document
   ({ format: config.backup.format, version, created, data }). On import every
   value is validated again by the key's own validator; keys this desktop does
   not know are left out. Restoring writes the values (all or none), closes the
   windows and restarts the desktop.

   Service 'backup': download(), snapshot(), open().

   The window (summary, import preview, restore) is backup-window.js, loaded
   when it first opens; the download stays here (the service, the reset
   section of the settings). */

import Desk from '../core/api.js';
import { dateStamp, backupText } from './pure.js';

const { t, storage } = Desk;
/* Validated by the core (validateConfig): an invalid site value is warned about and
   replaced by the default — no second default kept here */
const { filePrefix: PREFIX, maxBytes: MAX } = Desk.config.backup;

/** Writes the backup file. The default limit takes every file written here; one above the limit of
    this site is saved all the same, with a warning before the data here is given up for it. */
export function download() {
	const { text, size } = backupText(storage.snapshot(), MAX);
	Desk.dom.saveFile(text, `${PREFIX}-${dateStamp()}.json`, 'application/json');
	Desk.announce(t('backup.downloaded'));
	if (size > MAX) {
		const fmt = Desk.i18n.fmtBytes;
		Desk.dialog.alert(null, { title: t('backup.overLimit'), text: t('backup.overLimitText', { size: fmt(size), max: fmt(MAX) }) });
	}
}

export const backupService = Object.freeze({
	download,
	snapshot: () => storage.snapshot(),
	open: () => Desk.launch('backup')
});
