# Margin

Margin is a local, single-user reading workspace for immutable PDF and web snapshots. It keeps source material and annotations together without adding summaries, chat, or automatic knowledge extraction.

## What works

- Import a public PDF or HTML URL, or choose a local PDF from the Library.
- Preserve PDFs exactly and render them with a selectable PDF.js text layer.
- Extract public articles into a quiet reader view and archive their images locally.
- Save text highlights with optional Thesis, My thought, Application, and Concepts fields.
- Reuse a concept across documents and review all of its source contexts on one page.
- Select a passage, turn it into a highlight or a simple question/answer card with an optional image, and return from the card to its exact source context.
- Restore reading progress, notes, concepts, highlights, and cards after restarting the app.

Imported data lives in `./data` by default. The live SQLite database is excluded from Git, while a portable SQL snapshot and the immutable library blobs can be versioned in a private repository.

## Run locally

Requirements: macOS, Node.js 22 or newer, and npm. Google Chrome, Chromium, or Microsoft Edge is only needed for the JavaScript-rendered page fallback.

```bash
npm install
cp .env.example .env.local
npm run db:migrate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The database is also initialized automatically on the first request, so running the migration command explicitly is optional.

For a production-style local run:

```bash
npm run build
npm start
```

## Data and limits

- `data/knowledge.sqlite` contains document metadata, progress, highlights, concepts, and cards.
- `data/knowledge.sql` is a consistent, versioned snapshot of that database. Refresh it with `npm run data:snapshot` before committing data changes; the command is safe to run while Margin is open.
- `data/blobs/` is a SHA-256-addressed store for PDFs, HTML snapshots, and images.
- Card images use the same content-addressed blob store. Cards keep only the blob hash and metadata, so a future device sync can transfer card records first and fetch missing immutable blobs separately without duplicating identical files.
- Re-importing a ready URL opens the existing immutable snapshot. Re-importing a failed URL retries it.
- Defaults are 100 MiB per PDF, 10 MiB per HTML response, 25 MiB per asset, and 200 MiB of assets per document. Override them with the variables in `.env.example`.
- URL imports only accept public HTTP(S) sources. Local PDF uploads stay inside the local app. Private network targets, authenticated pages, paywalls, scanned-PDF OCR, interactive embeds, and source refresh are intentionally unsupported in this MVP.

To restore a fresh checkout, create `data/knowledge.sqlite` from `data/knowledge.sql` before starting Margin:

```bash
sqlite3 data/knowledge.sqlite < data/knowledge.sql
```

Only restore into a path that does not already contain a live database.

## Verification

```bash
npm test
npm run typecheck
npm run build
```

The test suite covers URL security rules, HTML extraction and sanitization, selectors, SQLite persistence, reading progress, cards, and cross-document concept aggregation. The application has also been smoke-tested with an arXiv paper and a static public essay in the local browser.

## Architecture

- Next.js App Router and TypeScript provide the UI and REST route handlers.
- Node's built-in SQLite driver runs versioned migrations in `lib/db/migrations.ts`.
- `lib/import/` contains URL validation, bounded downloads, Readability extraction, asset localization, and the Chromium fallback.
- Highlights use renderer-neutral selectors: block/offset plus quote context for HTML, and page-relative geometry plus exact text for PDF.
- The browser reads and writes through `/api`; no source or annotation data is stored in browser storage. This keeps a future hosted or native Apple client possible without changing the core data model.

## Next ideas (not implemented)

### End-of-reading reflection

After finishing a document or chapter, Margin should offer a short optional reflection rather than an automatic summary. The goal is to capture the reader's own synthesis: what mattered, what changed or became clearer, unresolved questions, possible applications, and whether they would return to the source. This should become a first-class, versioned object attached to a document or chapter—not a loose chat transcript.

### Anki integration

Cards are stored locally in Margin with source provenance. Each source becomes an Anki deck named after the source title. The Cards page can send cards directly to a running Anki Desktop through the AnkiConnect add-on (code `2055492159`), creating new notes and updating existing ones before opening Anki's deck browser. It can also download a backup Anki deck package (`.apkg`) with the same per-source decks, images, source context, and stable note identifiers. An optional AnkiConnect API key can be supplied through `ANKI_CONNECT_KEY`.
