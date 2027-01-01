# Break 90

A golf scorecard, GPS rangefinder and practice coach that runs in the phone's browser. Plain HTML, CSS and JavaScript with no build step and no server. Rounds are stored on the phone only.

- `docs/` is the whole site. `npm test` runs the calculation tests.
- Course photos are South African national aerial photos, State Copyright © CD:NGI, served by OpenStreetMap South Africa. No key is needed. An optional Esri key for newer photos can be entered in the app and is never stored here.
- Hole positions in `docs/js/holes.js` and other map shapes use OpenStreetMap data (ODbL), part of it through Overture Maps.
- Wind comes from Open-Meteo. Only the green's rounded position is sent.
- Fonts are Caprasimo and DM Sans, both under the SIL Open Font License (see `docs/fonts/`).
- When app files change, raise the version in `docs/sw.js` so phones pick up the update.
