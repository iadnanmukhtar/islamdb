# IslamDB

IslamDB is a bilingual Quran and hadith study application. Its SolidStart and Bootstrap reader provides Quran contents, Mushaf pages, verse study, translations, tafsir, hadith collections, and Sharḥ commentary. The Express API reads the HadithDB MySQL corpus and uses Meilisearch for full-text search.

## Run locally

Use Node.js and npm in both the project root and `client/`. The API loads domain modules from a sibling HadithDB checkout with its dependencies installed. It also needs access to a populated HadithDB MySQL database. For a different checkout location, set `HADITHDB_ROOT` to its absolute path.

The API reads settings from `~/.hadithdb/settings.json`. Set `ISLAMDB_SETTINGS` to use a different settings file, or `ISLAMDB_MYSQL_URL` to override the database connection. For full-text search, configure `MEILI_HOST` and `MEILI_SEARCH_KEY` for a populated index. The default index name is `islamdb_v1`.

In one terminal, start the API from the repository root.

```sh
npm ci
npm run build
npm start
```

In a second terminal, start the reader.

```sh
cd client
npm ci
npm run build
HOST=127.0.0.1 PORT=3006 node .output/server/index.mjs
```

Open the [local reader](http://127.0.0.1:3006/). The frontend proxies API calls to port 3005 by default. Set `ISLAMDB_API_ORIGIN` on the frontend process to use another API server.

## Explore the reader

| Route | What to try |
| --- | --- |
| `/quran` | Browse by juz, surah, or manzil. Filter the contents or open the Navigate drawer. |
| `/quran:2:255` | Study an ayah and compare translations. |
| `/quran/page/1` | Read a Mushaf page and select a word to study its ayah. |
| `/bukhari:1` | Read a hadith in Arabic and English and follow its commentary links. |
| `/books?sharh` | Browse Sharḥ works and open their source-book outlines. |
| `/quran/review` | Practice recitation and review memorized passages. |
| `/notebook` | Save reading notes and link passages. |

## Verify changes

Run `npm test` from the root for the API tests. With the API and reader running at the addresses above, run the frontend type check and Playwright suite. The browser tests use the Chrome channel.

```sh
cd client
npm run check
npm test
```

## Project references

- [Reader and study guide](docs/PHASE-3.md) covers local workflows, offline behavior, and account-backed features.
- [API and search setup](docs/PHASE-2.md) covers index configuration and synchronization.
- [MySQL schema](docs/MYSQL-SCHEMA.md) and the [URL compatibility matrix](docs/URL-COMPATIBILITY.md) document the migration from HadithDB.
