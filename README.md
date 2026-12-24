# Stash

Stash is a free, mobile-first web app (PWA) for cataloging personal collections: cross-stitch floss, books and anything else you collect. It works offline, keeps data on the device, speaks Português (Brasil) and English, and backs up to Google Drive or exports to a file.

## What's in v0.1

- Collections from templates: cross-stitch floss, books, records and CDs, board games, Nintendo Switch games, plants, stamps and coins, and a custom template with your own fields.
- Items with typed fields, photos (resized on the device to 1600 px WebP), a quantity stepper, duplicate, and delete with a 10-second undo.
- Floss: DMC chart with the 489 solid colors (type a number, get the name and swatch; see which colors you have and which are missing), color grid, "low/out" badges and a shopping list filter.
- Floss for a pattern: photograph or paste a pattern's DMC color list (photos are read on the device with Tesseract) and get what's missing from the collection, with skein counts, to share or copy, plus the closest colors already owned for the missing ones.
- Books: ISBN lookup on BrasilAPI (Brazilian sources), Google Books and Open Library, covers from those sources (with "Find missing covers" for books already saved), barcode scan (BarcodeDetector, with ZXing as a fallback), cover grid and a "lent out" filter.
- Search across all collections or inside one, ignoring accents and case. Filters on any choice field, sort by any field.
- Backup and export: full `.zip` (data.json + photos/), JSON, CSV per collection, import of `.zip`/`.json` (merge or replace) and CSV with column mapping.
- Google Drive backup with the `drive.file` scope into a "Stash" folder, keeping the last 10 backups; restore with merge or replace; daily automatic backup while the app is open and signed in, and a one-tap backup on Home once that sign-in (about an hour) has ended.
- Language follows the phone (any `pt` locale gets pt-BR), with an override in Settings. Light, dark or system theme.

## Develop

```sh
npm install
npm run dev       # http://localhost:5173/stash/
npm test          # Vitest: translations, CSV, ISBN, backup round-trip and merge
npm run build     # type-check and build to dist/
```

The app is served from `/stash/` for GitHub Pages. Set `BASE_PATH=/` to build for another host.

## Google Drive setup

The client ID of the live site is in `src/lib/drive.ts`. It is public, and Google only accepts it from `https://ntak1.github.io`. To host Stash somewhere else, or to test Drive backup on `localhost`, use your own:

1. Create a Google Cloud project and enable the Google Drive API.
2. Set up the Google Auth Platform with the External audience, then choose Audience › Publish app. `drive.file` isn't a sensitive scope, and leaving the app in Testing limits it to listed test users.
3. Create an OAuth client ID of type "Web application" with your site's address as an authorized JavaScript origin.
4. Put the client ID in `.env.local` as `VITE_GOOGLE_CLIENT_ID`.

## Deploy

`.github/workflows/deploy.yml` runs the tests and build on every pull request, and deploys `main` to GitHub Pages. In the repository settings, set Pages › Source to "GitHub Actions".

## Layout

- `src/templates` collection templates with labels in both languages
- `src/data/dmc.json` DMC chart, solid colors only. Approximate swatch colors from [craft-color-codes](https://www.npmjs.com/package/craft-color-codes) by [MakeBead](https://makebead.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), with names tidied and translated to Portuguese
- `src/db` Dexie database and the repository layer every screen goes through
- `src/lib/backup.ts` one serializer for Drive backup, export and import
- `src/lib/drive.ts` Google Identity Services and Drive REST calls
- `src/i18n/locales` `pt-BR.json` and `en.json`; a test fails if a key is missing in either
