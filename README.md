# GPX viewer

A web app for viewing and editing GPX tracks of hikes and tours on [Mapy.com](https://mapy.com) maps.

- Import GPX files (tracks, routes, waypoints) with the button or by dropping them on the page.
- Move, add and delete points; split, cut, merge, reverse, simplify, extend or draw tracks. Everything can be undone.
- See distance, ascent, descent and time, with an elevation profile linked to the map.
- Export one track or all of them as GPX. Heart rate and other extension data is preserved.

There is no server. Tracks are stored in your browser (IndexedDB), so export anything you want to keep safe or move to another device.

## Mapy.com API key

The map background needs a free key from [developer.mapy.com](https://developer.mapy.com/account/). Paste it under **API key** in the app; it is stored only in your browser. For local development you can instead put it in `.env.local` (see `.env.example`).

Don't add the key to the GitHub workflow: it would be published inside the site's JavaScript.

## Development

```sh
npm install
npm run dev
npm test
npm run build
```

## Deployment

Every push to `main` is tested, built and published to <https://stefanbartos.github.io/gpx-viewer/> by `.github/workflows/deploy.yml`.
