# P2 — Shell

> JPKCom Desktop — package documentation — © Jean Pierre Kolb — MIT License

The shell is the core part `shell` (`src/shell/index.js`). It owns everything around the windows:
the menu bar (model, status area, clock, language switch, fitting), the dock, the desktop icons,
"All apps", keyboard shortcuts, context menus, title-bar fitting, notification banners, deep links,
file drops and the power screens (boot, restart, shut down). It is a port of the original
`desktop.js` (Menus model, Dock, Icons, Launcher, Shortcuts, Links, Drop, context menus, Chrome,
clock + language, MenubarFit/TitleFit, Power, the banner half of Notify).

Every part starts on its own (`part()` in `index.js`): one that throws is reported and left out,
the rest keeps working. The shell has no `requires`; it reaches the window manager and every
other service at the moment of use (`service('wm')?.…`), so it also boots without them.

## Files

| File | Provides |
|---|---|
| `index.js` | descriptor: i18n `shell` + `wm`, styles, the `launcher` app, storage keys, reset group `dock`, setup |
| `menus.js`, `menus.css` | the menu engine (foundation; service `menus`) |
| `menubar.js`, `menubar.css` | menu bar model (brand, app, site, Window, Help), status area — service `menubar` |
| `clock.js` | clock button `#mb-clock` — service `clock` |
| `lang.js` | language button `#mb-lang` — service `langmenu` |
| `menubar-fit.js` | `body.mb-tight` and the app-name tooltip |
| `title-fit.js` | WM decorator: `--title-side`, `.is-folded`, "More actions" |
| `dock.js`, `dock.css` | the dock — service `dock`; `cleanPins(v, max, resolve?)` (pure): a stored pin list → valid ids, each through `resolve` (the dock passes `pinTarget`), no duplicates (first wins), at most `max`; `pinTarget(id, get, canPin?)` (pure): the id a pin stands for — an alias's target, unless the target is itself still an alias (cycle) or cannot be pinned while the alias can |
| `desktop-icons.js`, `desktop-icons.css` | desktop icons — service `desktop`; `desktopApps(apps)` (pure): the apps with `desktop: true`, never an alias (it inherits its target's flag, ARCHITECTURE §7); `covered(rect, rects)` (pure): an icon that windows hide completely (on a phone: any open window) is no Tab stop until a part of it shows |
| `launcher.js`, `launcher.css` | "All apps" — service `launcher`; `launcherEntries(apps)` (pure): never the launcher, dropped files or collection items — alias items (`item: true`, a bookmark pointing at an app) included; the Catalog apps themselves (kind `collection`, e.g. Bookmarks, Showcase) are listed. About this desktop counts the same set |
| `shortcuts.js` | shortcut registry — service `shortcuts` |
| `context-menu.js` | context menus — service `contextmenu` |
| `notifications.js`, `notifications.css` | banners — service `notifications` (`Desk.notifyBanner`) |
| `deeplinks.js` | `#/path`, `#app=`, `#app=<id>&path=`, `#search=`, history — service `deeplinks` |
| `drop.js`, `drop.css` | dropped files — service `drop` |
| `power.js`, `power.css` | boot screen, restart, shut down — service `power` |
| `contrib.js` | helper: follow a contribution point (`module:loaded` / `module:failed`) |

## Services

| Service | API |
|---|---|
| `menubar` | `render()`, `addStatus(el, order) → remove()`, `update(id)` |
| `dock` | `render(force?)`, `bounce(id)`, `tileFor(appId) → .tile`, `pins()`, `isPinned(id)`, `canPin(id)`, `pin(id)`, `unpin(id)`, `canMove(id, ±1)`, `move(id, ±1)`, `reset()`, `isCustom` (getter), `size()`, `setSize('small'\|'medium'\|'large')`, `sizes()`, `magnify()`, `setMagnify(on)` |
| `launcher` | `open(q?)`, `close(returnFocus?)`, `toggle()`, `isOpen()`, `relabel()` |
| `desktop` | `render(force?)`, `select(btn)`, `enabled()` (config), `hidden()`, `setHidden(hidden)` |
| `shortcuts` | `add({ id, keys, run, label, hint, scope, app, inEditable, when }) → remove()` (or `add(fn)` — `fn(e) → true` when handled), `list()`, `watch(frame)`, `parse(spec)`, `matches(parsed, e)` |
| `contextmenu` | `add(selector, items(el, ctx), { label, select }) → remove()`, `resolve(el)`, `open(el, x, y, keyboard)`, building blocks `appItems(app, extra)`, `windowItems(win)`, `pinItems(app)`, `linkItems(app)`, `group(...lists)`, `addressOf(app)` |
| `notifications` | `show({ title, body, icon, tint, app, url, meta, date, timeout, run }) → { close() } \| null`, `clear()`, `when(ms)`, `stamp(ms)` |
| `deeplinks` | `linkFor(win)`, `hashFor(win)`, `hashOf(info)` (pure: the hash for what `hashFor` collected), `open(hash)`, `parse(hash)`, `start()` |
| `drop` | `handlers() → [{ id, module, label }]`, `handle(id, def) → remove()`, `open(files, target?)`, `kindOf(file)` |
| `power` | `boot()`, `restart()`, `shutdown()`, `isOff()` |
| `clock` | `tick()`, `seconds()`, `setSeconds(on)`, `button` |
| `langmenu` | `render()`, `set(code)`, `items()`, `button` |

### Menu bar model

Registered through `menus.register()` (ARCHITECTURE §20):

| id | order | compact | Content |
|---|---|---|---|
| `brand` | 0 | keep, `host` | glyph `config.brand.glyph`, aria `shell.brandMenu` (`config.brand.menuLabel`): About this desktop, Settings, — Wallpaper, Backup, — `config.site.home` ("Classic website"), `config.site.legal` (on phones without the entries a folded site menu already offers), — Restart, Shut down |
| `app` | 10 | keep | label: active app name (else `config.brand.menuLabel`); items: "Copy link to this window" (not while `wm.canLink(win)` is false — a file from the device) + `wm.menu.app(win)`; a window kind without its own menu (only Quit) gets About this desktop, How it works before Quit; without a window: About this desktop, How it works |
| `site-<id>` | 20+ | fold | one per `site/apps.js` `menus[]` entry |
| `window` | 80 | fold | `wm.menu.window()` |
| `help` | 90 | fold | How it works, — the author's profiles (`config.author.links` → `author-<id>` apps) |

Entries for apps that cannot open now (panel or module missing) are left out. Site menus:

```js
menus: [{ id: 'pages', label: { en: 'Pages', de: 'Seiten' },
          items: ['about', '-', { collection: 'bookmarks' }, { label: { en: 'Docs' }, url: 'docs/' },
                  { label: 'More', items: ['imprint', 'privacy'] }] }]
```

`{ collection: id }` expands to `Open <collection>` (its Catalog app) and the groups as submenus
(or the items directly when the collection has no groups). `{ label, items }` is one level of
submenu; a grouped collection inside it is listed flat (its groups' items separated by `-`), because
the engine opens one submenu level (`siteEntries(list, depth)`). Invalid entries are warned and skipped (`cleanSiteMenus`).

**Status area** (`#mb-status`): `menubar.addStatus(el, order)` — search 10, language 80,
weather 85, clock 90 (weather and clock, both calendar openers, side by side as in the original). Hovered status buttons get the shared highlight (`.mb-right .mb-item:hover`).

### Shortcuts

Built in: `config.search.shortcut` (Mod+K) toggles the search (only while a `search` service
exists; a module shortcut with the id `search` replaces it; `null` — also `false` or `''` — switches it
off: no key, no row in `list()`), F3 and Ctrl+↑ the overview (Ctrl+↑ not
while typing), Ctrl+Backquote / Ctrl+IntlBackslash the next window, with Shift the previous one.

Key specs: `Mod` (Ctrl or ⌘ — either is accepted, as in the original), `Ctrl`, `Alt`, `Shift`,
`Meta`, then a `KeyboardEvent.key` name (`K`, `F3`, `ArrowUp`, `/`, `Space`) or a physical code
(`Backquote`, `IntlBackslash`, `KeyK`, `Digit1`). `inEditable` (true/false/`(e) → boolean`, default:
combinations with Ctrl/⌘/Alt and function keys) decides whether a shortcut fires while typing in
a field. `scope: 'window'` fires only while a window of the contributing module (or `app`) is active.

A modal dialog has the keyboard to itself. While a question over the whole page or All apps
(`[aria-modal="true"]` outside a window) is open, every shortcut pauses — the key does nothing in the
browser either; only `search` still runs from All apps and takes their place. Esc closes the dialog as
usual. A question inside one window pauses the `scope: 'window'` shortcuts while it has the focus; other
windows stay within reach, and coming back puts the focus into the question again.

`list()` returns `[{ id, keys (first spec), combos, display, label, scope, module }]` — `display` is
ready to show (the `hint`, else every combination through `i18n.keys()`).

### Text in another language

Names and labels that fall back to another language than the page's (an app name `{ en, de }` while the
page is in a third language, a site menu label, a locale key the language lacks) carry their `lang`
(and `dir`, `Desk.dom.markLang`): dock labels (the button too while its accessible name is the bare
name), desktop icon and launcher labels, menu items filled from an app (`item.lang`), site menus and
their items, the app menu title and window titles (`registry.nameLang(app)`). Folded site menus keep it
in the host menu on phones.

### Context menus

Resolution order: `data-contextmenu="none"|"native"|"click"` on an ancestor (`click`: a right-click
clicks that element) → menus/popovers
(`.menu .calendar .tilemenu .boot .power-off .dropzone`: none) → **registered menus** (the matching
element closest to the target wins; a string `label` goes through `L()`) → menu bar (a right-click
opens a menu title, the clock or the weather; other status buttons such as language and search do
nothing, as in the original) →
dock item / bare dock → All apps item → zoom button (none: the tile menu's long press) → title bar
or the focused window (window menu) → window content (browser menu) → desktop icon → desktop.
Long press (550 ms) for touch and pen; the ContextMenu key and Shift+F10 open at the element's centre
with the first item focused.

## Contributions consumed

| Point | Shape | Consumer |
|---|---|---|
| `shortcuts` | `[{ id, keys, run(e), label, hint, scope, inEditable, when }]` | `shortcuts.js` |
| `contextMenu` | `[{ selector, items(el, ctx), label?(el), select?(el) }]` | `context-menu.js` |
| `files` | `{ <kind>: { accept: ['.md'], mime: RegExp \| 'text/', label, multiple, max, order, open(file \| files, ctx) } }` | `drop.js` |

`files`: a file goes to the first handler (by `order`, default 50) whose `mime` matches its type
or whose `accept` lists its extension; a handler without both takes the files of the built-in kind
named by its key (`image`, `text`, `audio`, `video` — MIME type, else extension). `multiple: true`
gets all its files at once (playlists), otherwise one after the other (`max`, default 10; a number or
`(ctx) → number`). `plan(handlers, files, ctx)` (pure) splits a drop into what opens and what is left out.
`ctx = { target, files }` (`target`: the element dropped on — the viewer can take the first image
itself when it was dropped on its window). Images without a handler go to `viewer.openFile(file, ctx)`.
`label` (e.g. `'@editor.dropLabel'` = "text in the editor") feeds the overlay's hint "Opens {list}".

## Bus events

Emitted: `power:down { restart }` (the screen starts to go dark), `dock:change { pins }`, `popovers:close { except: 'launcher' }`.
Consumed: `window:open/close/focus/minimize/change`, `apps:change`, `lang:change`, `env:compact`,
`store:change`, `storage:reset`, `storage:restore`, `service:provide`, `trash:change`, `vault:change`,
`module:loaded`, `module:failed`, `popovers:close`, `desk:ready` (deep links start, then the boot screen).

## Config keys read

`brand.menuLabel`, `brand.glyph`, `credit`, `author.links`, `languages` (through i18n), `site.home`,
`site.legal`, `site.origin` (shared links), `dock.size`, `dock.magnify`, `dock.pins`, `dock.max`,
`desktop.icons`, `boot.enabled`, `boot.ms`, `power.shutdownUrl` (URL or `{ lang: url }`, http(s) only),
`search.shortcut`, `notify.hideMs`, `notify.maxBanners`, `ui.animMs`. All read defensively (invalid → default).

## Storage keys (declared in the descriptor)

| Key | Type | Reset group | Meaning |
|---|---|---|---|
| `dock` | json | `dock` (order 30) | own pin list (validated ids, alias ids resolved to their target and written back, at most `config.dock.max`) |
| `docksize` | text | `settings` | `small` / `medium` / `large` |
| `magnify` | text | `settings` | `on` / `off` |
| `icons` | text | `settings` | `shown` / `hidden` |
| `seconds` | text | `settings` | clock with seconds `on` / `off` |

sessionStorage `booted` (boot screen once per session; `theme.js` reads it before the first paint).

## i18n

Namespace `shell` (`locales/en/shell.js`, `locales/de/shell.js`); also uses `core` and `wm` keys.
`shell.clockDate` orders the clock's date parts per language (`{weekday} {day} {month}`;
German `{weekday} {day}. {month}`). The two-language toggle's accessible name ends with the action in
the TARGET language (`shell.langToggle` "Sprache: {current}.", then the other language's
`shell.langSwitchTo`, read from its own `locales/<code>/shell.js` along its lookup chain; until loaded,
the current language's phrase, naming the target in the current language, `displayName(next, lang)`,
"Auf Englisch umschalten"): German UI reads "Sprache: Deutsch. Switch to English", as in the
original. The name comes from the button's content — two visually hidden spans, the action's span with
`lang` (and `dir` when it runs the other way) of the target language — not from `aria-label`, which is
one string without a language: screen readers would speak the English action with the German voice.
`title` keeps the joined text. Dock items carry their state in the name: `shell.dockOpen` ("Notes,
open"), `shell.dockMinimised`, `shell.dockTrashFull` (plural, "Trash, 3 items"). Three or more
languages get a menu of radio items, each named in its own language and marked with it (menu item
`lang: code` → `lang`, and `dir` when it runs the other way than the page; `menus.js` `labelLang()`), so
screen readers pronounce each name correctly.

## Icons

`ti-layout-grid` (All apps), `ti-world` (language), `ti-dots` (More actions), `ti-search`
(launcher field), `ti-file-import` (drop), `ti-x` (banner close), `ti-bell` (banner default),
`ti-power` (off screen), the brand glyph (`config.brand.glyph`, default `jpk`).

## CSS

Layer `shell` (+ `compact` for `body.compact`): `menubar.css`, `dock.css`, `desktop-icons.css`,
`launcher.css`, `notifications.css`, `drop.css`, `power.css`. Tokens only (no colour literals);
z-indexes from `--z-*` (the drop zone sits at `--z-notification + 10`). Body classes set by the
shell: `files-over` (files are dragged over the page: iframes let the pointer through), `dock-small`, `dock-large`, `dock-magnify`, `dock-dragging`, `icons-hidden`, `mb-tight`.

## Deviations from the original and why

- **Declarative menus** instead of `model()`: site menus come from `site/apps.js`, the brand menu's
  home/legal entries from the config; the hard-coded Pages/Tools/DB/Bookmarks menus, imprint/privacy
  ids and `/` vs `/en/` links are gone. Author links stay in the Help menu (as in the original).
- **Collections** replace the fixed tool/link categories: `{ collection: id }` in a site menu.
- **Desktop icon columns** use a wrapping flex column (`wrap-reverse`) instead of the
  `direction: rtl` grid trick — the same look, and mirrored correctly in right-to-left languages.
- **Desktop icons** skip aliases like the default dock pins do (since 1.3): an alias inherits
  `desktop: true` from its target and showed a second icon.
- **Dock**: "All apps" and the trash are optional (no crash without them); the trash tile shows the
  app's `iconFull` while `trash.count() > 0`; ids are escaped in selectors; Alt+arrows, drag and the
  "Move left/right" items follow the visual direction in RTL; `config.dock.pins`/`max` added.
  With magnification on, the grown tiles also make room (`dock.css`, "makes room"): the hovered item
  and its direct neighbours get the width they gained as `margin-inline` (half on each side, with a
  transition), so the neighbours and the separator move aside instead of being drawn over. The
  original only scaled the tiles with `transform`, so hover never changed the layout. Off while
  reordering (`dock-dragging`, dock.js measures the items then) and in the compact layout.
  **Aliases** (ARCHITECTURE §7, since 1.3): a pin of an alias id — in the own list or in
  `config.dock.pins` — pins the target and shows the target's name and icon. The dock resolves the own
  list when it loads it (start, reset, backup restore; a list another tab wrote is resolved in memory
  only, so two tabs never answer each other's writes) and again on `apps:change` (an alias registered
  later, e.g. by the vault), drops the duplicates that resolving creates (the first one keeps its place)
  and writes the list back when it changed (`dock:change` is emitted then, outside the start). An id
  the registry does not know stays as it is. `pinTarget(id, get, canPin)` (pure) is the rule: a visible
  alias of an app that cannot be pinned stays the alias (as in 1.2), and so does an alias that does not
  end at an app (a cycle) — a resolved id is never an alias again, so resolving settles in one pass.
  The dock passes `dockable()` as `canPin` (not hidden, not `nodock`, not the launcher), not
  `pinnable()`: availability changes while modules define their kinds after the shell's setup, and the
  first resolution is written back. A visible alias whose target is not registered yet keeps its id.
  Before 1.3 a stored pin of a hidden alias (an old id kept for old links) vanished.
- **Launcher** matches with `fold()` (core/text.js) and the desktop's language, as the search does, and leaves
  keys of an input method that is still composing alone. It lists `registry.list()` minus collection items and transient apps (the original listed
  the manifest's top-level apps); "Search everywhere" only when a search module is loaded.
- **Shortcuts** became a registry with key specs, labels (help panel), scopes and contributions;
  the original's function form `add(fn)` still works.
- **Context menus** consume `contextMenu` contributions (Catalog items, the trash's dock item, …)
  and offer their building blocks to them; `data-contextmenu` opt-outs added.
- **Drop** dispatches through `files` contributions instead of fixed image/text/audio/video handlers;
  images go to the viewer service instead of creating transient image apps here. One message names what a
  drop left out — files no handler takes and those above a handler's `max` ("“11.txt” and 2 more files were
  not opened"). While files are dragged (`body.files-over`) frames let the pointer through, so a file
  released over a web window reaches the desktop; only a drag that enters the browser window directly over
  the active web window's frame stays with its page until it leaves the frame once.
- **Deep links** reject paths with backslashes or control characters (browsers read `\` as `/` and
  drop tabs/newlines, so `#/\host` would be an open redirect — present in the original too), and
  `open()` refuses any path that resolves to another origin. A page path the router does not allow
  (`router.pageAllowed`: the desktop's own root or `index.html`, `config.vault.dir`) is ignored silently —
  it would otherwise land in the default page app (`#/index.html` → an empty "About" window).
  `parseHash` also drops paths that cannot be pages of the site: a scheme-like first segment
  (`#/blob:…`, `#/data:…`) and dot segments (`#/../../etc/passwd`, also `%2e`) — before, they opened
  the default page app with "Page unavailable" and a 404 request.
  `hashOf()` writes a `%` as `%25` where the one decoding in `parseHash` would lead to another path
  (`#/search?q=R%2526D` for `/search?q=R%26D`); other paths stay as they are (`#/%C3%9Cbung.html`).
- **Deep links to a window's own location** (`#app=<id>&path=/…`): new. Written and read only for apps with
  `linkPaths: true`; the path is checked twice — by `parseHash` (the `#/…` rules) and by the app's kind
  (`wm.acceptUrl(app, path, 'link')`); a refused path opens the app at its start page. Unknown parameters
  after `app=<id>` are ignored, so later formats degrade to opening the app. A link for a web window the
  session has just restored wins over the restored location (its frame is still loading: untouched), as
  a `#/<path>` link does for a restored page window (p04, `reopen`).
  At its start page a routed web window is written as `#/<path>`; anywhere else as `&path=` or, without
  `linkPaths`, as `#app=<id>` — never with a query the link would drop.
- **History**: every new window is an entry `{ desk, id, hash, trail }`. `hash` is what the address bar shows
  and follows the active window; `trail` lists what this entry and the (at most 49) ones before it opened,
  `{ id, open }` with the hash that opens it again (it follows that window while the entry is current). Back
  closes the windows of every entry it leaves behind, Forward opens those of every entry it passes, also over
  several steps and after a reload. An entry without `trail` (written by 1.4) stands for its own window.
- **Legal entries on phones**: the original dropped imprint/privacy from the brand sheet because its
  folded Pages menu listed them. The port only drops the `site.legal` entries a site menu already
  offers, so they stay reachable when the site menus do not include them.
- **Clock date** comes from a locale template instead of a German/English branch.
- **Boot screen** shows the author credit ("JPKCom Desktop by Jean Pierre Kolb", `config.credit`) and
  replaces the pre-paint cover on `desk:ready`. **Shut down** goes to `config.power.shutdownUrl` or to
  an off screen with a power button (the original went to the classic website); the rest of the page
  is `inert` meanwhile — every body child but the off screen, also overlays added later. The keyboard
  is shut out too: from the moment the screen starts to darken `power.isOff()` is true, the shortcuts
  ignore every key and a guard in the window's capture phase stops every `keydown`/`keyup` before
  any other listener (menus, context menu, the search's "/"); sound stops (`power:down`, every
  `<audio>`/`<video>` of the page and of same-origin frames pauses; sound in a web window of another origin
  or a sandboxed one cannot be stopped from here — its frame stays in the page, because removing it would
  drop unsaved text in it without its `beforeunload` question); the power button keeps its default
  Enter/Space/Tab behaviour. Back after a `shutdownUrl` can restore the page from the back/forward
  cache still dark and guarded: a persisted `pageshow` while off reloads it with the boot screen
  (`initPower()`). When a window makes the browser ask before the page goes (`beforeunload`: the editor,
  while text is stored nowhere) and the user stays, the screen, the guard and `inert` go again about a
  second after the answer and `isOff()` is false (`leave()`) — also from the off screen's power button.
  A page in a web window that asks by itself is not noticed here, and a slow server looks the same: a page that is
  still there about four seconds after it was told to go (the time the question is open does not count) gets the
  button "Back to the desktop" on the dark screen (`.power-back`; it has the focus, the rest of the page is
  `inert`). It brings the desktop back with the text in the web window and returns the focus to the window. A load
  that is still under way is called off (`window.stop()`), but not when the browser gave it up itself, as it does
  after "stay" (`navigateerror` of the Navigation API, where there is one): an upload in the window goes on.
  Restart and shut down save the session first. The brand menu's "Restart …" and "Shut down …" ask
  first with a sheet (`dialog.confirm`, Cancel / Restart or Shut down; new — the original acted at
  once although the labels end in an ellipsis); `power.restart()` / `power.shutdown()` themselves act
  at once (Backup and Reset call `restart()` after their own question).
- **Banners** are generic (`notifications.show`), the feed logic is the notify module's.
- **Banners never cover the desktop icons** (the original let them lie on the first icon and take its
  clicks) **nor a window's title bar**: on wide screens the stack sits next to the icon columns (`--icons-w`,
  their measured width; a banner keeps at least 240 px), on phones the icon grid moves below the stack
  while one is shown (`body.has-notifs`, `--notifs-h` on `body`). Where a title bar one can see lies in the
  way, the stack goes right below it (`--notifs-top`; `clearTop()`, pure) — on a phone that is every open
  window —, with too many in the way at least the active one's stays free. `fit()` in `notifications.js`
  follows a `ResizeObserver`, the window events and the icons, never while the pointer or the focus is on
  the stack. Icon labels break at hyphenation points (`hyphens: auto`),
  on phones at most two lines.
- **Menu engine fix** (`menus.js`): Esc now also closes a menu that was opened by mouse while the focus
  stayed outside it (a context menu under a still pointer); before, only items with focus reacted.
- **Focus after a menu item** (`menus.js` `activate()`; the original dropped it to `<body>`): before
  the action runs, the focus goes back — from a menu of the bar to where the person was before entering
  the bar (a window, the desktop; WAI-ARIA menubar), else the bar button; from a context menu or
  dropdown to its opener. A sheet the action opens (Restart …, Shut down …) therefore returns there.
  Should the focus still end on `<body>` (the dock rebuilt its buttons), it goes to the same app's dock
  item, the active window or the bar. **Tab** in an open menu returns to the bar button (or the opener)
  first, so the browser's own Tab continues after the menu bar — not past the menu at the end of
  `<body>`.
- **Forced colours** (Windows High Contrast): menus get a frame, the focused item the system's
  `Highlight`; the selected desktop icon too (and no longer every tile with the forced outline);
  the dot of a running app in the Dock is filled with `CanvasText`.
- **Light wallpapers**: `html[data-wp-tone=light]` (panels, `wallpaper.js`) puts a darker layer over
  `--menubar-bg` and a backplate under the white icon labels; the icons' focus ring has a dark halo.
- **Notification close button**: a 44 px hit area around the drawn 20 px circle on touch screens and
  phones (WCAG 2.5.8).
- `document.title` follows the active window in the window manager (`wm.docTitle`), not in the shell.
