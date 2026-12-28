# Parked and open items

## Next steps (update as you go)
1. Run `tests/manual/touch.md` on an iPhone (Safari) and record the result here (Android Chrome passed steps 1–25 before step 19 changed to touch Copy, R-TOUCH-02; steps 19, 26 and 34 are not tried on a real phone yet; opened from GitHub Pages, since opening from disk is no longer supported).
2. Try the calendar export (R-SHARE-09) in a real calendar and record the result in R-SHARE-09 and help 22: export a workspace with a 2-week cycle, an Until date and a reminder, import it into a **new Google calendar** (and into Apple Calendar or Outlook if available), and check:
   - the dates, a time past midnight and free/busy (Away and *Around these times* free, the rest busy);
   - **whether Google keeps the reminder** (not documented; Apple and Outlook are said to);
   - **what Google does when the same file is imported again** (skips the events or updates them; sources disagree).
3. Run `tests/manual/password-manager.md` in Chrome (R-SHARE-11) and record the result there: whether Chrome offers to save the password after Save file and Create link, fills it in next time, and offers to update it after *Suggest one*.
4. The parked items below.

## Parked
- **[P]** **The open-time card on touch (R-UI-19):** the card of an open stretch shows on mouse hover only; on a touch screen the long-press menu (R-TOUCH-02) could show the same details. Parked **[U]**: a phone or touch screen is unlikely to be used for finding open time at this stage.
- **[P]** **Hiding the kiosk's mouse pointer** (`docs/kiosk/README.md` → step 8, *The mouse pointer*): on the desktop (labwc) a pointer shows where the last tap landed, because the desktop turns taps into mouse clicks. Taking the system's mouse away hides it but kills touch everywhere (the old `99-kiosk-no-pointer.rules`), so any way to hide it must keep the mouse: e.g. an invisible pointer theme set in `~/.config/labwc/environment`, not yet tried on the Pi.
- **[P]** **The kiosk's brightness from the room's light** (`docs/kiosk/README.md` → step 9): today the dimmer goes by the clock (night hours, `NIGHT_PERCENT`), so a dark winter evening before `NIGHT_FROM` still wakes the screen at full brightness, and a lit kitchen at night wakes it dim until a touch. A PIR sensor can't measure light. A BH1750 light sensor on I2C (3.3V, GND, SDA pin 3, SCL pin 5; I2C switched on with `raspi-config`; read with `smbus2`) would let the dimmer set the brightness from the room's light, keeping the night hours as the fallback when no sensor is found. It must face the room and not catch the screen's own light.
- **[P]** **A dark look at night in the planner:** even at the lowest backlight a white page glares in a dark room, and the dark theme roughly halves it. A theme option such as *Automatic: dark at night* would change the app (R-UI-08, both languages, tests), not just the kiosk files; parked until the kiosk's night brightness has been tried.
- **[P]** **Live View at an address of its own** **[U]** (R-GRID-12): today Live View is started with its button, and a reload comes back into it only through `prefs.live` in browser storage. Two ways, not yet chosen:
  - **(a) A flag on the same page:** `index.html?live` (or `#live`), and `&live=1` on the kiosk address (R-SHARE-10), which would set `prefs.live` as `&layout` sets the layout. Small: no new files, CSP unchanged, the same modules.
  - **(b) A page of its own** (`live.html` with its own entry module): it could load less on the Pi 3B, but only after splitting the editor's code out of the circular imports (R-CODE-01), a restructuring the *no rewrites* rule leaves to a future maintainer. It also means a second copy of the markup and CSP `<meta>` and two entry points to test.
  - **Pros (either way):**
    - The kiosk opens straight into Live View after a reboot even when the read-only overlay has wiped `prefs.live`. Today `kiosk-data.sh` can pass `&layout` but not Live View.
    - A tablet or phone can bookmark Live View, or add it to the home screen.
    - The address says what the screen is for, whatever a browser last had saved.
  - **Cons and open questions:**
    - What *Stop Live View* does at that address: go to the planner (and does a reload then come back to Live View?) or be hidden, for a read-only screen. The kiosk also shows recipes and other tabs, so hiding it may not suit.
    - A query string (`?live`) is sent to GitHub Pages; harmless for a flag (the data and password stay in the fragment), but a fragment is cleared after a link opens (R-SHARE-10), so `#live` would have to set `prefs.live` to survive a reload.
    - With a cycle of several weeks, a wiped browser still asks which week today is in (R-CYC-05): a tap, no typing, but nothing that a cold start can avoid.
    - The kiosk guide (steps 5 and 10), `/kiosk-sync`, help and tests would need updating.
  - **Leaning (a)**, unless memory measured on the Pi shows the editor's code matters.
- **[P]** Real-device testing of the touch gestures on **iOS Safari** (`tests/manual/touch.md`; Android Chrome passed the steps before step 19 changed).
- **[P]** **Towards TypeScript or React**: **left to a future maintainer [U]**, see `docs/architecture.md` → *Maintenance and handover*. The path discussed when the code became ES modules (R-CODE-01), in this order: (1) **types without a build**: JSDoc types on `state` and on what `parseData` returns (the data format), `// @ts-check` per file and `tsc --noEmit` (TypeScript as a dev dependency only) in `npm run lint`, so the app stays static files; (2) **pure logic apart from the DOM**: `piecesOf`, `laneLayout`, `overlapSet`, `parseData`, `icsText`, `personStats`… in files that never touch `document`, which carry over unchanged, while the DOM code is what React would replace; (3) React/JSX needs a build step, which the rule *static files, no build* excludes today: a separate decision. For people reading the code, the terse one-line style and short names (`S`, `selK`, `cw()`) cost more than modules did; a readability pass is not planned (same section).
