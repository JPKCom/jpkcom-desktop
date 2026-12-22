# P3 — Panels

> JPKCom Desktop — package documentation — © Jean Pierre Kolb — MIT License

The core part `panels` (`src/panels/index.js`, kind `core`, loaded after `wm` and `shell`): the
native windows Settings, Wallpaper, Backup, Trash, About this desktop and How it works, the
appearance preferences (theme, accent), the wallpaper layer with its motif generators
(`src/wallpapers/`), the trash store, the backup file and the PWA registration.

## Files

| File | Purpose |
|---|---|
| `src/panels/index.js` | descriptor: apps (each with `load: () => import('./…')`), storage keys, reset groups, services; `windowStyles` |
| `src/panels/settings.js` | theme/accent preferences, row helpers, section and row registry (`sections()`, built-in rows as `{ id, section, order, when }`), `redraw()`, `show()` |
| `src/panels/settings-window.js` | *window* — the sidebar, what each built-in row draws, the reset section; the hooks `mount`/`relabel`/`reopen`/`serialize`/`restore` |
| `src/panels/wallpaper.js` | wallpaper layer, motif registry, service |
| `src/panels/wallpaper-window.js` | *window* — the wallpaper panel (previews, swatches, custom colour and gradient) |
| `src/panels/backup.js` | backup download (service) |
| `src/panels/backup-window.js` | *window* — summary, import preview, restore |
| `src/panels/trash.js` | trash store, the question before emptying, service, dock menu |
| `src/panels/trash-window.js` | *window* — the list of deleted items |
| `src/panels/about.js` | *window* — About this desktop |
| `src/panels/help.js` | *window* — How it works (generated) |
| `src/panels/install.js` | service worker registration, install offer, offline reset, legacy cache sweep |
| `src/panels/pure.js` | pure helpers the boot needs (contrast, wallpaper values, trash items, file dates, row order) — unit-tested |
| `src/panels/pure-window.js` | *window* — pure helpers only the windows use (backup and reset summaries, backup rows and reset plan with hidden groups, About name and row parts) — unit-tested |
| `src/panels/settings.css`, `wallpaper.css`, `panels.css` | `@layer panels` + `@layer compact` — `windowStyles`: every rule is inside a panel window |
| `src/wallpapers/kit.js` | the motif contract (`checkMotif`) and SVG building blocks |
| `src/wallpapers/author.js` | author motifs: `author-monogram` (glyph `jpk`), `author-emblem` (`icons.logo('jpkcom')`), `author-blueprint` |
| `src/wallpapers/motifs.js` | `waves`, `dunes`, `aurora` (heavy), `orbit`, `horizon`, `graphite` |
| `src/wallpapers/index.js` | `BUILTIN_MOTIFS` |
| `tests/p03-panels.test.mjs` | unit tests of `pure.js`/`pure-window.js` and the motif list; the boot does not reach the window files |

## Apps (kind `native`)

**Window code on demand** (§8 `load`): every panel app names its window file with
`load: () => import('./…')`; the six files *window* above and the three sheets (`windowStyles`) come with
the first panel window that opens, everything else stays in the boot. `about.js` and `help.js` are
window files as a whole (their services `about`/`help` — `open()` — are in `index.js`). A window opens at
once with a spinner and mounts when its code is there (`win.ready`); what the boot keeps reaches the open
panels through `views` sets the window files fill (`redraw()`, the wallpaper panel's `sync()`), and
`Desk.launch('settings', { section })` hands the section over (mount on a new window, `reopen` on an open
one — an open while the code still loads keeps its options for the mount, §19.1).

| Id | Name | Icon | Notes |
|---|---|---|---|
| `about-desktop` | `@about.title` | `config.brand.glyph` (fallback `ti-info-circle`) | `fixed`, 360×500 |
| `settings` | `@settings.title` | `ti-settings` | hooks `mount(win, body, bar, { section })` (a native panel with `mount()` gets the open options, so `Desk.launch('settings', { section })` also picks the section of a new window), `relabel` (rebuilds in the new language), `reopen(win, { section })`, `serialize` → `{ section }`, `restore` |
| `wallpaper` | `@wallpaper.appName` | `ti-wallpaper` (teal) | |
| `backup` | `@backup.appName` | `ti-archive` | |
| `trash` | `@trash.title` | `ti-trash`, `iconFull: 'tif-trash'` | `nodock` (the dock places it itself and shows `iconFull` while `trash.count() > 0`) |
| `help` | `@help.appName` | `ti-help-circle` | |

## Services

**`settings`**

```ts
show(sectionId?)                 // opens the window at a section (Desk.showSettings) — Desk.launch('settings', { section });
                                 //   a section without rows now leaves the window where it was
sections() → [{ id, label, icon, tint, order }]   // sections that have rows now (built-in rows by their when(),
                                 //   contributed ones by what their render(ctx) gives — without loading the window)
redraw()                         // rebuilds open settings windows (focus kept via data-key)
row(label, hint, control)        | row({ label, hint, control })
toggle(key, label, hint, checked, onChange, plain)        | toggle({ key, label, hint, checked, onChange, plain, disabled })
segments(key, label, hint, options, value, onChange)      | segments({ … })   // options [[value, text, lang?]] or [{ value, label, lang }]
select(key, label, hint, options, value, onChange)        | select({ … })
button(key, label, run, disabled)                         | button({ key, label, run, disabled, primary, danger })
addSection({ id, label, icon, tint, order }) → remove()   // runtime (site scripts); modules use the descriptor
addRow({ id, section, order, render(ctx) }) → remove()
get() → { theme, accent, resolved }      set('theme' | 'accent', value) → boolean
```

Labels and hints may be text (`'@ns.key'`, `{ lang: text }`, plain strings) or nodes. Prefer `'@ns.key'`
over `t('ns.key')`: a key or map entry that falls back to another language than the page's is then
rendered as `<span lang>` (`Desk.dom.langText`), option labels get `lang` the same way (WCAG 3.1.2). `data-key`
identifies a control across redraws; radios additionally by value.

**`wallpaper`**: `register(motif, { module }?) → boolean` (with a module id — or `motif.module` — the
motif goes again on `'module:failed'` of that module; an active one falls back to the default while the
stored choice is kept), `unregister(id) → boolean` (module motifs only), `set(value) → boolean`, `get()`, `menuItems()` (radio
items for a context menu), `motifs() → [{ id, name }]`, `keyOf(value)`, `open()`.

**`backup`**: `download()`, `snapshot()`, `open()`. **`trash`**: `add(type, title, data) → boolean`
(`false`: the item is not in the bin — it could not be stored, or a removal of several items in one go has filled
the bin; the caller keeps it and says so. A full bin, `config.trash.max`, makes room for one deleted item by dropping
its oldest; of several added in the same task only the first does that),
`count()`, `list()`, `putBack(id) → Promise<boolean>`, `purge(id)`, `empty()`, `askEmpty() → Promise` (opens the
window and asks once its content is there; resolves when the question is answered), `open()`. **`about`**, **`help`**: `open()`. **`install`**: `state`
(`'installed' | 'offer' | 'share' | 'menu' | 'off'`), `enabled`, `run()`.

## Contributions consumed

- `settingsSections: [{ id, label, icon, tint, order }]` — extra sections (shown only when they have rows).
- `settings: [{ id, section, order, render(ctx) → Node | Node[] | null }]` — rows. `ctx` = `{ section, row,
  toggle, segments, select, button, redraw, h, t, L }`. **A contribution with the id of a built-in row
  replaces it.** Read live on every redraw (failed modules are withdrawn by the loader).
- `storage`/`resetGroups` of every module (through the storage registry) — backup summary and reset section.
  Hidden groups (`visible()`, ARCHITECTURE §14) get no reset row; the backup window lists one only when the data
  it shows (the stored values, or the file in a preview) holds one of its keys.
- `trash` types of every module (`storage.trashType(type)`) — put back; `app` decides the tile.
- `consent` services (`consent.list()`) — one switch per offered service in "Online services".
- `shortcuts.list()` — the help panel shows each entry's ready `display` (every combination, or the
  layout hint such as Ctrl + ^ / Ctrl + \`), and the window overview row names the keys of the `overview`
  and `next-window` shortcuts (falls back to a text without keys when they are missing).

## Contributions offered

- `contextMenu: [{ selector: '#dock .dock-item[data-app="trash"]' }]` — the trash tile's menu in the dock:
  Open, a separator, "Empty Trash …" (disabled while empty; opens the bin and asks there), as in the
  original. It wins over the shell's generic dock menu (contributions resolve first).

Built-in sections and rows (`order`):

| Section | Rows |
|---|---|
| `general` (10) | `lang` 10 (segments for ≤ 3 languages, a select for more; each language named in its own language, `displayName(code, code)`, and marked with its `lang`), `restore` 20 (needs `session.setKeeping`), `seconds` 40 (needs `clock.setSeconds`/`seconds`), `install` 60 (PWA ready) |
| `look` (20) | `theme` 10, `accent` 20 (config accents + custom colour picker with contrast hint), `wallpaper` 30 |
| `dock` (30) | `icons` 10 (`desktop.setHidden/hidden/enabled`), `docksize` 20 (`dock.size/setSize/sizes`), `magnify` 30 (`dock.magnify/setMagnify`), `dockreset` 40 (`dock.reset`, `dock.isCustom`) |
| `online` (40) | `consent` 10 — one switch per `consent.list()` service; intro text only when the section has rows; hidden when empty |
| `data` (50) | `storage` 10 (`store.usage()` + `fmtBytes`), `backup` 20, `trash` 30 |
| `reset` (90) | `reset` 10 — every group `storage.resetGroups()` shows now, with its state (a group with `visible()` that answers no and holds no data has no row, ARCHITECTURE §14); "Select all" and the confirmation cover only the shown groups, a pick whose group went hidden is dropped, the confirmation focuses Cancel, and a key still held down (auto-repeat) neither answers it nor asks again, and it closes whenever the shown groups change (it never turns a confirmed part into everything, or the reverse); "Reset everything" (every shown group picked) resets every registered group, hidden ones included, removes every key of this desktop (`store.names()`: never the keys of another installation whose namespace starts with this one, ARCHITECTURE §14 "Whose keys"; a leftover of a removed module named `<x>-<declared name>` makes `<ns>-<x>` look like one, so it and the other `<x>-…` leftovers stay — §14 limit 4) and calls `vault.forget?.()` — its confirmation names no group |

Rows whose service is missing are left out, so the section list follows what is loaded.

## Events

| Event | Payload | When |
|---|---|---|
| `theme:change` | `{ theme, resolved, accent }` | theme or accent changed, or the system scheme changed while `auto` |
| `wallpaper:change` | `{ value }` | `wallpaper.set()`, a choice or reset in another tab (this one follows and writes nothing back) |
| `trash:change` | `{ count }` | any change of the trash (also from another tab) |
| `install:change` | `{ state }` | **new**: install offer arrived/used, app installed, display mode changed |
| `install:update` | `{}` | **new**: the service worker has a new version ready (`desk:update`); a banner (`notifyBanner`, `settings.updateReady`/`updateReadyHint`, run = reload) comes with each message, never two at once, and again in the new language after a language switch (which clears all banners) |

Listened to: `store:change`, `storage:reset`, `storage:groups`, `consent:change`, `consent:register`, `service:provide`,
`module:loaded`, `module:failed`, `dock:change`, `vault:change`, `install:change`, `env:motion`, `env:compact`.

## Config keys

`theme.default`, `theme.accent`, `theme.accents`, `theme.allowCustomAccent`; `wallpaper.default`,
`.motifs` (ids offered, in order), `.colors` `[{ id, color, name }]`, `.gradients`
`[{ id, from, to, dir, name }]`, `.images` `[{ id, src, name, credit, tone }]` (src: a path on this site;
tone: `'light'` for a light picture — see "Wallpaper tone" below; default `'dark'`),
`.reducedEffects` (`'auto' | 'on' | 'off'`); `trash.days`, `trash.max`; `backup.format`,
`.filePrefix`, `.maxBytes` (largest file the import accepts; the default takes every backup the desktop can write.
A download that would be larger is written without line breaks; one still above the limit is saved and an alert says
that it cannot be restored here) (`trash.*` and `backup.*` are validated by the core's `validateConfig()`; the
panels read them as they are); `about.rows` (array of `{ label, value }` or a language map of such arrays —
**replaces** the automatic rows system/apps/languages (named in the current language, `displayName(code, lang)`)/licence; a value is a text or an array of parts,
texts and `{ text, lang?, abbr? }` — `[{ text: 'HTML', abbr: 'Hypertext Markup Language' }, ', ',
{ text: 'Vanilla JavaScript', lang: 'en' }]` renders `<abbr title>` and `<span lang>`; `pure.js` `rowParts()`), `about.moreInfo` (app id or URL),
`about.copyright` `{ holder, since }` (holder: a name, or its parts with their languages
`[{ text: 'Jean Pierre', lang: 'fr' }, { text: 'Kolb', lang: 'de' }]` — joined with spaces, each part with a
`lang` gets a `<span lang>`; a holder equal to the project author gets the author's parts automatically); `credit`; `brand.name`, `brand.logo`, `brand.glyph`;
`site.description` (help intro); `search.shortcut` (help text); `pwa.enabled`. Every entry is checked;
invalid ones are warned about and skipped.

## Storage keys

| Key | Type | Reset group | Notes |
|---|---|---|---|
| `theme` | text | `settings` | `dark` / `light` / `auto` |
| `accent` | text | `settings` | config accent id or `#rrggbb` (with `allowCustomAccent`) |
| `wallpaper` | json | `wallpaper` (20) | validated value; a listed motif not registered yet is kept and applied when it registers; the original's motif ids `monogram`, `emblem`, `blueprint` map to `author-…` (stored values, old backups, `set()`) and a migrated stored value is re-saved |
| `trash` | json | `trash` (80) | `{ items: [{ id, type, title, data, deleted }] }`; expired items dropped on load; unknown types kept |

Reset group `offline` (95, no keys; registered only when service workers exist): unregisters the service
worker whose scope is exactly this installation's root (a desktop at `/` leaves the one in `/desk/` alone)
and deletes the caches of `sw.js`'s naming scheme for this root, whatever the namespace
(`install.js` `ownCaches(root)`: `<namespace>:<base>:<version>-<hash>` and `<namespace>:<base>:pages`, the
pattern `sw.js` uses on activation; ARCHITECTURE §14), plus the caches named in
`config.offline.legacyCaches` (`legacyMatcher(list)` from `src/core/config.js`, never a name of the scheme
above, any folder).
With a non-empty list `install.js` also sweeps those legacy caches (`scheduleSweep()`): 30 s after
`controllerchange` (the hand-over to a new worker), and 3 s after `load` on each start when this page does
not register the worker (`pwa.enabled: false`, no manifest link, insecure context). It skips the sweep
while a worker at another script URL than this installation's `sw.js` controls the page, because that
worker would re-create the caches at once. While a worker at `sw.js`'s URL controls the page, the page
does not delete them itself either: it posts `{ type: 'desk:legacy-sweep' }` to that worker, and `sw.js`
sweeps only while it is in charge of its registration (P12). After a rollback the controller may be the
earlier worker back at the same URL — it ignores the message and keeps its caches. Only an uncontrolled
page deletes them itself.
`docksize`, `magnify`, `icons`, `seconds` belong to the shell (P2); the rows here go through its services.

## i18n namespaces

`settings`, `wallpaper`, `backup`, `trash`, `about`, `help` (en + de). Accent names: `settings.accent.<id>`
(fallback: the id). Motif names: `wallpaper.motif.<name>`. Also offered for other parts:
`wallpaper.menu`, `trash.empty`. (Keys no source refers to are removed, so translators never
translate dead strings — `npm run i18n:check` warns about them.)

## Motif contract

```js
{ id, name, bg, tone?, heavy?, available?() → boolean, build(uid, { reduced }) → SVGElement }
```

`tone` (`'light' | 'dark'`, optional): how light the motif is under the white menu titles and icon
labels; without it the brightest `#hex` colour in `bg` decides.

**Wallpaper tone**: `apply()` sets `html[data-wp-tone=light|dark]` for every wallpaper (`pure.js`
`wallpaperTone()`): a colour by its luminance, a gradient by its brighter end, a motif by `tone` or its
`bg`, a picture by its config `tone` (default dark). Light means a luminance above 0.18, where white text
falls below 4.5:1. On a light wallpaper the menu bar lays a darker layer over `--menubar-bg` and the
icon labels get a backplate (shell CSS) — Sunset, Lagoon, Lavender and Forest count as light at their
bright end, the default JPKCom gradient stays dark.

Every id inside a motif carries the `uid` prefix. `heavy` motifs (aurora's full-screen blur) get
`{ reduced: true }` when `config.wallpaper.reducedEffects` is `'off'`, or `'auto'` with reduced motion
(they re-render on `env:motion`). Modules register with `Desk.wallpaper.register(motif)`; the site lists
the id in `config.wallpaper.motifs`.

## Deviations from the original and why

- **Lists from registries**: backup keys, reset groups and trash types come from the descriptors
  (storage registry) instead of the hand-kept `KEYS`, `RESET` and `TYPES`; a new module needs no edit here.
  Backup summaries are built per reset group (counts from `count()`, otherwise the key labels).
- **Old backups**: files of the original (keys `jpkdesk-…`) are imported — the prefix is stripped when the
  stripped name is a known key. Keys this desktop does not know are left out and mentioned in the preview.
- **Restoring is all or nothing**: the values are written while the windows are open (`storage.restore()`). When
  they do not fit, the old ones are back, the windows stay and the backup window shows the error. Otherwise the
  windows close — what the apps write while closing is overwritten once more — and the desktop restarts.
- **Putting back** an item its app cannot store (full storage) leaves it in the bin and says so (alert sheet).
- **Trash emptying asks with a core sheet** (`Desk.dialog.confirm`, ARCHITECTURE §23) instead of an inline
  box; focus after put back/delete moves to the neighbouring item. Items of types no module declares
  right now stay (put back disabled) instead of being dropped; the bin redraws on `module:loaded` and
  `module:failed`, so put back follows the types that exist. The panel is not rebuilt while the question
  opens, so cancelling returns the focus to "Empty Trash …"; after emptying it lands on the heading. The full/empty icon is `iconFull` on the
  app (the dock reads it) instead of mutating the app.
- **Settings sections and rows are a registry**; weather, notifications and fortune rows of the original
  are contributions of their modules; online services are generic consent switches. Language: segments
  for up to three languages, a select for more. Accent: config accents plus an optional custom colour;
  `--on-accent` is computed for every accent (black or white, whichever has more contrast), and
  `--accent-ring` (`pure.js` `accentRing()`): the accent for focus rings and selection marks, mixed towards
  black (light theme) or white (dark theme) until it reaches 3:1 against `--win-bg` (WCAG 1.4.11) — a
  custom `#ffd400` is 1.4:1 on the light theme's windows. Recomputed on every theme or accent change.
- **Dock size, magnification, desktop icons, clock seconds** are owned by the shell (P2); the settings
  rows call its services instead of writing the keys and body classes themselves.
- **About**: rows from `config.about.rows` (values may carry `lang`/`abbr` parts, see Config keys) or
  automatic (system — "Vanilla JavaScript" in a `<span lang="en">` as in the original, through the
  `{stack}` placeholder of `about.systemValue` —, apps count — the same set All apps lists, Catalog apps included, collection items not —, languages, licence), the
  credit "JPKCom Desktop by Jean Pierre Kolb" (link to `config.author.url`) and the copyright from
  `config.about.copyright` — no personal rows of the original. The author's name keeps the original's
  language spans (`fr` "Jean Pierre", `de` "Kolb"): the translated sentence is built with a sentinel in
  place of the name and split there, so no translated fragments are put together.
- **Partial reset**: the windows come back after the restart unless the group `session` (or everything) was chosen:
  the session is saved before the windows close and written again as the page goes; the windows of an app whose
  module's data was reset come back without their stored `state` (`pure-window.js` `windowsAfterReset()`).
- **Closed panels are released**: `unmount` takes the panel out of `views` (`release()`), so a closed window is not
  kept until the next change.
- **Help**: rows appear only for parts that are loaded — and only what works here: moving, resizing and zooming not
  in compact mode (redrawn on `env:compact`), sorting the Dock only with a fine pointer; neutral wording (window controls, Search);
  the keyboard list is generated from `shortcuts.list()` (its `display`); the overview row names its
  keys ("F3 or Ctrl+↑ …, Ctrl+^ switches to the next window") from the same list. Two rows (new) say how
  Tab leaves the apps that take it over: the editor (Esc, then Tab) and the terminal (Tab on an empty
  line) — shown while that app is available.
- **Accent contrast hint**: two whole sentences (`accentContrastWhite` / `accentContrastBlack`) instead of
  a colour word put into a sentence. While the custom accent picker is dragged the pane is not rebuilt
  (own keys redraw on `store:change` only when another tab wrote them).
- **Wallpaper motif ids**: the author motifs are `author-monogram`, `author-emblem`, `author-blueprint`
  (neutral names in the registry); the original ids are accepted as aliases.
- **Install**: the service worker is registered only when a `<link rel="manifest">` exists (`index.html`
  ships it; a site that deploys without the PWA files removes it), with the installation root as scope;
  the share-sheet hint names no browser.
- **Wallpaper**: picture wallpapers (`config.wallpaper.images`), a reduced-effects aurora, and the author
  emblem drawn as a group (not a nested `<svg>`, which the wallpaper layer's CSS would stretch).
