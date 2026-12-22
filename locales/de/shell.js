/* JPKCom Desktop — shell strings: German — © Jean Pierre Kolb — MIT License
   Keys: see locales/en/shell.js */
export default {
	/* Menus */
	brandMenu: '{name}-Menü',
	contextMenu: 'Kontextmenü',
	menuOf: '{name}: Aktionen',

	/* Brand menu */
	aboutDesktop: 'Über diesen Desktop …',
	settingsMore: 'Einstellungen …',
	wallpaperMore: 'Hintergrund anpassen …',
	backupMore: 'Sichern und wiederherstellen …',
	classicSite: 'Klassische Website',
	restart: 'Neustart …',
	shutdown: 'Ausschalten …',
	restartAsk: 'Den Desktop jetzt neu starten?',
	restartText: 'Die Seite wird neu geladen. Noch nicht gesicherte Änderungen in offenen Fenstern gehen verloren.',
	restartDo: 'Neu starten',
	shutdownAsk: 'Den Desktop jetzt ausschalten?',
	shutdownText: 'Noch nicht gesicherte Änderungen in offenen Fenstern gehen verloren.',
	shutdownDo: 'Ausschalten',

	/* App, site and Help menus */
	copyDeskLink: 'Link zu diesem Fenster kopieren',
	openCollection: '{name} öffnen',
	help: 'Hilfe',
	howto: 'Bedienung',

	/* All apps */
	allApps: 'Alle Apps',
	allAppsDesc: 'Alle Apps auf einen Blick, mit Suche',
	openLauncher: 'Alle Apps öffnen',
	searchEverywhere: 'Überall nach „{q}“ suchen',

	/* Clock */
	clockDate: '{weekday} {day}. {month}',
	clockLabel: '{date}, {time}',
	clockLabelCalendar: '{date}, {time}, Kalender',

	/* Language switch */
	langToggle: 'Sprache: {current}.',
	langSwitchTo: 'Auf {name} umschalten',
	langMenu: 'Sprache: {current}',

	/* Dock */
	dockAdd: 'Zum Dock hinzufügen',
	dockKeep: 'Im Dock behalten',
	dockRemove: 'Aus dem Dock entfernen',
	dockReset: 'Dock zurücksetzen',
	moveLeft: 'Nach links verschieben',
	moveRight: 'Nach rechts verschieben',
	dockOpen: '{name}, geöffnet',
	dockMinimised: '{name}, im Dock abgelegt',
	dockTrashFull: { one: '{name}, ein Objekt', other: '{name}, {n} Objekte' },

	/* Desktop */
	desktopMenu: 'Schreibtisch',
	wallpaperMenu: 'Hintergrund',
	showIcons: 'Symbole einblenden',
	hideIcons: 'Symbole ausblenden',

	/* Notification banners */
	notifications: 'Mitteilungen',
	notifClose: 'Mitteilung schließen',

	/* Files dropped onto the desktop */
	dropTitle: 'Loslassen zum Öffnen',
	dropSub: 'Öffnet {list}',
	dropNope: '„{name}“ lässt sich hier nicht öffnen',
	dropLeft: { one: '„{name}“ und eine weitere Datei wurden nicht geöffnet', other: '„{name}“ und {n} weitere Dateien wurden nicht geöffnet' },
	dropLeftMax: {
		'=0': '„{name}“ wurde nicht geöffnet (höchstens {max} auf einmal)',
		one: '„{name}“ und eine weitere Datei wurden nicht geöffnet (höchstens {max} auf einmal)',
		other: '„{name}“ und {n} weitere Dateien wurden nicht geöffnet (höchstens {max} auf einmal)'
	},

	/* Shut down */
	powerOff: 'Der Desktop ist ausgeschaltet',
	powerOn: 'Einschalten',
	powerStill: 'Diese Seite ist noch geöffnet',
	powerBack: 'Zurück zum Desktop',

	/* Keyboard shortcuts (help) */
	scSearch: 'Suchen',
	scOverview: 'Alle Fenster zeigen',
	scNext: 'Nächstes Fenster',
	scNextKeys: 'Strg+^',
	scPrevious: 'Vorheriges Fenster',
	scPreviousKeys: 'Strg+Umschalt+^',

	/* Stored values (backup, reset) */
	storeDock: 'Apps im Dock',
	storeDockSize: 'Dockgröße',
	storeMagnify: 'Vergrößerung im Dock',
	storeIcons: 'Schreibtischsymbole',
	storeSeconds: 'Uhrzeit mit Sekunden',
	resetDock: 'Dock-Belegung',
	resetDockHint: 'Angeheftete Apps und ihre Reihenfolge'
};
