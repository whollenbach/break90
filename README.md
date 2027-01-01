# Break 90

A golf scorecard, GPS rangefinder and practice coach that runs in the phone's browser. Plain HTML, CSS and JavaScript with no build step and no server. Rounds are stored on the phone only.

- `docs/` is the whole site. `npm test` runs the calculation tests.
- Map shapes come from OpenStreetMap (ODbL). Satellite images come from Esri and need your own free key, entered in the app and never stored here.
- When app files change, raise the version in `docs/sw.js` so phones pick up the update.
