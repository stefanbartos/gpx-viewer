# GPX viewer

A web app for viewing and editing GPX tracks of hikes and tours on [Mapy.com](https://mapy.com) maps.

- Import GPX files (tracks, routes, waypoints) with the button or by dropping them on the page.
- Move, add and delete points; split, cut, merge, reverse, simplify, extend or draw tracks. Everything can be undone.
- See distance, ascent, descent and time, with an elevation profile linked to the map.
- Switch between Mapy.com (outdoor, basic, aerial, winter), OpenTopoMap, OpenStreetMap and CyclOSM.
- Export one track or all of them as GPX. Heart rate and other extension data is preserved.

There is no server. Tracks are stored in your browser (IndexedDB), so export anything you want to keep safe or move to another device.

## Mapy.com API key

Mapy.com maps need a key from [developer.mapy.com](https://developer.mapy.com/account/). Without one, the app shows OpenTopoMap.

- **Published site:** the build uses the `VITE_MAPY_API_KEY` repository secret. Set it with `gh secret set VITE_MAPY_API_KEY`, then run the workflow again. The key is readable in the site's JavaScript, so create one only for this site and replace it if it is misused.
- **Local development:** put the key in `.env.local` (see `.env.example`).
- **Your own key:** enter it under **API key** in the app. It stays in your browser and takes precedence.

## Development

```sh
npm install
npm run dev
npm test
npm run build
```

## Deployment

Every push to `main` is tested, built and published to <https://stefanbartos.github.io/gpx-viewer/> by `.github/workflows/deploy.yml`.
