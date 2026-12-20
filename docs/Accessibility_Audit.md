# Accessibility Audit — AREA

Target: WCAG 2.1 level AA · Audit dates: 2026-12-18 (simulated browser) and 2026-12-19 (Firefox) · Audited version: first pass on `d6c2ee9`, second pass and Firefox tests after the fixes in section 5, except the live messages fix (4.1.3), which was added afterwards (branch `feat/connexion`)

## 1. Summary

| Client | Status |
| --- | --- |
| Web | **Not yet AA.** Measured colour contrasts pass in all four themes. In Firefox, axe, keyboard, zoom and narrow-width checks found no problem on the screens tested. One issue remains open (section 5), and the screens that need a connected SoundCloud account are still to be tested in a browser (section 6). |
| Mobile (Android) | **Not audited.** The client does not exist in the repository yet. |

## 2. Method and tools

| Check | Tool | What it covers |
| --- | --- | --- |
| Colour contrast | WCAG 2.1 contrast formula applied to the colours in `web/src/styles.css` | Text (minimum 4.5:1), borders and controls (minimum 3:1), in the four themes |
| Structure, names, roles, labels | axe-core 4.14.1 in jsdom (simulated browser), with a mocked API; WCAG 2.0/2.1 A and AA rules plus best practices | The screens listed in section 4, in the dark theme |
| Dialogs and page titles | Scripted checks in jsdom | Opening and closing calls, cancel event (sent by the browser on Escape), document title |
| Screens in a real browser | axe DevTools (axe-core 4.10.3) in Firefox 162.0, WCAG 2.1 AA rules | The screens listed in section 6, in the dark and light themes |
| Keyboard, 200% zoom, 320 px width | Manual test in Firefox 162.0 | The screens listed in section 6 |

Limits of this method:

- jsdom does not draw the page. The contrast values in section 3 were therefore calculated from the CSS. axe also checked contrast in Firefox for the dark and light themes, but Kermit and Go were not tested in a browser.
- Images, emojis and the embedded SoundCloud player were not measured.
- jsdom does not implement modal dialogs. Focus movement and the Escape key rely on the browser's native `<dialog>` and were confirmed in Firefox on the "Add widget" dialog.
- Automated tools only detect part of accessibility problems. No screen reader test has been done.
- The axe script was a one-off and is not committed. Section 6 gives a procedure anyone can repeat.

## 3. Colour contrast

Each value is the lowest ratio measured on the page background (top and bottom of the gradient) and on cards.

| Element | Minimum | Dark | Light | Kermit | Go |
| --- | --- | --- | --- | --- | --- |
| Secondary text | 4.5 | 4.7 | 6.0 | 4.9 | 6.5 |
| Accent text (headings, links) | 4.5 | 7.0 | 5.7 | 4.7 | 4.8 |
| Error messages | 4.5 | 6.4 | 5.6 | 5.1 | 5.2 |
| Borders of fields and buttons | 3 | 3.7 | 3.3 | 3.4 | 3.3 |

To check a value, enter two colours from this table in any contrast checker:

| Theme | Page background (top / bottom) | Card | Accent text | Error | Border |
| --- | --- | --- | --- | --- | --- |
| Dark | `#0f0a19` / `#191423` | `#1e1923` | `#b794f0` | `#f07a7e` | `#77718a` |
| Light | `#f5dfbd` / `#f3ebdf` | `#fffdf9` | `#7d4a12` | `#a32a22` | `#8a7660` |
| Kermit | `#b9d9a4` / `#e3f0d8` | `#f3f7ec` | `#23632f` | `#982626` | `#527456` |
| Go | `#b9b457` / `#c9c66f` | `#d8d58c` | `#3a4501` | `#7a0c0c` | `#5c5a1b` |

### Fixed

| Problem | Before | After | Commit |
| --- | --- | --- | --- |
| Light: accent text too pale | 1.4 | 5.7 | `53ed204` |
| Light: secondary text too pale | 3.1 | 6.0 | `53ed204` |
| Dark: purple accent used as text | 2.3 | 7.0 | `c5b8704` |
| Dark: error messages | 4.0 | 6.4 | `c5b8704` |
| Kermit: secondary text | 3.1 | 4.9 | `d6c2ee9` |
| Go: accent text | 4.1 | 4.8 | `d6c2ee9` |
| All themes: borders of fields and buttons | 1.3 to 1.4 | 3.3 to 3.7 | the three commits above |
| Light, Kermit, Go: account link unreadable on hover | 1.3 to 1.4 | above 4.5 | `53ed204`, `d6c2ee9` |
| All themes: faded minimum temperatures in widgets | below 4.5 | above 4.5 | the three commits above |

The theme control is exposed as a switch named "Dark theme", can be used with the keyboard, and respects the reduced motion setting.

## 4. axe results by screen

| Screen | Violations, first pass | Violations, second pass |
| --- | --- | --- |
| Home (`/`) | 0 | 0 |
| Login (`/login`), empty and with errors | 0 | 0 |
| Register (`/register`), empty and with errors | 0 | 0 |
| Profile (`/profile`) | 0 | 0 |
| Demo (`/demo`), empty | 1 best practice (`region`) | 0 |
| Dashboard (`/dashboard`), one SoundCloud widget | 1 best practice (`region`) | 0 |
| "Add widget" dialog, before a widget is chosen | 1 best practice (`region`) | 0 |
| "Add widget" dialog, widget chosen | Not tested | 0 |
| "Modify widget" dialog | 2 critical (`label`, `select-name`), 1 best practice (`region`) | 0 |

axe could not conclude on some rules in jsdom, including the main landmark, the level-one heading and the content of the SoundCloud player. A separate check found exactly one `<main>` and one `<h1>` on every screen. The other rules were rechecked in Firefox (section 6), except on the screens with a widget.

## 5. Issues found

### Fixed

| Problem | WCAG criterion | Fix |
| --- | --- | --- |
| The "Refresh every" number field and its unit list had no accessible name | 4.1.2 (A) | `aria-label` on both, in `web/src/dialogs/WidgetConfigForm.tsx` |
| Focus did not move into the dialogs and Escape did not close them | 2.4.3 (A) for focus | Native modal `<dialog>`, shared by both dialogs, in `web/src/dialogs/Modal.tsx` |
| Every screen had the same title, "AREA" | 2.4.2 (A) | Title set for each route, in `web/src/layout/AppLayout.tsx` |
| The dashboard had no main landmark or level-one heading, and the login and register pages started at heading level two | Best practice | `<main>` and `<h1>` added, in `web/src/dashboard/DashboardPage.tsx` and `web/src/pages/AuthPage.tsx` |
| Field errors on the login and register pages, and loading, status and error messages in the dialogs, widgets and profile page, were not exposed as live messages to screen readers. Found by reading the code; axe did not report it | 4.1.3 (AA) | `role="alert"` on errors and `role="status"` on loading and status messages, in `web/src/pages/`, `web/src/dialogs/` and `web/src/widgets/WidgetPanel.tsx`. Roles checked in jsdom on most of these screens; announcement not yet confirmed with a screen reader |

### Not fixed

| Problem | WCAG criterion | Why | Planned fix |
| --- | --- | --- | --- |
| Widgets can only be moved and resized with the mouse, in `web/src/dashboard/DashboardCanvas.tsx` | 2.1.1 (A) | Needs new controls in the interface, unlike the other fixes | Add position and size controls to "Modify widget" |

## 6. Tests in a real browser

Procedure:

1. Start the product with `./run`, then open each screen at `http://localhost:8080`.
2. Run the axe DevTools extension or Lighthouse (Accessibility category), in the dark and light themes.
3. Go through registration, login and adding a widget using only the keyboard. In the dialogs, check that focus moves inside on opening, stays inside, that Escape closes them, and that focus returns to the button that opened them.
4. Repeat at 200% zoom and at a width of 320 px.
5. Record the results below.

The Dark and Light columns give the number of issues reported by axe for WCAG 2.1 AA, with best practices turned off. "Pass" in the Keyboard only column means that the actions available on the screen were completed without a mouse, with a visible focus indicator. For the dialog, it means that Enter opens it, Escape closes it and focus returns to the "Add widget" button. "Pass" for zoom and width means that nothing was cut off or overlapping and that no horizontal scrolling was needed.

The rows marked TODO need a connected SoundCloud account.

| Screen | Tool and version | Dark | Light | Keyboard only | 200% zoom and 320 px | Date and tester |
| --- | --- | --- | --- | --- | --- | --- |
| Home | axe DevTools, axe-core 4.10.3, Firefox 162.0 | 0 | 0 | Pass | Pass | 2026-12-19, Rosa Carvalho |
| Login, empty and with field errors | axe DevTools, axe-core 4.10.3, Firefox 162.0 | 0 | 0 | Pass | Pass | 2026-12-19, Rosa Carvalho |
| Register, empty and with field errors | axe DevTools, axe-core 4.10.3, Firefox 162.0 | 0 | 0 | Pass | Pass | 2026-12-19, Rosa Carvalho |
| Dashboard, no widget | axe DevTools, axe-core 4.10.3, Firefox 162.0 | 0 | 0 | Pass | Pass | 2026-12-19, Rosa Carvalho |
| Dashboard, with a widget | TODO | TODO | TODO | TODO | TODO | TODO |
| "Add widget" dialog, service list failed to load | axe DevTools, axe-core 4.10.3, Firefox 162.0 | 0 | 0 | Pass | Pass | 2026-12-19, Rosa Carvalho |
| "Add widget" dialog, widget chosen | TODO | TODO | TODO | TODO | TODO | TODO |
| "Modify widget" dialog | TODO | TODO | TODO | TODO | TODO | TODO |
| Profile | axe DevTools, axe-core 4.10.3, Firefox 162.0 | 0 | 0 | Pass | Pass | 2026-12-19, Rosa Carvalho |
| Demo, no widget | axe DevTools, axe-core 4.10.3, Firefox 162.0 | 0 | 0 | Pass | Pass | 2026-12-19, Rosa Carvalho |

The audit must be updated when the workflow builder, the administration area and the mobile client are added.
