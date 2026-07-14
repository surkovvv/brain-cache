# Margin

Margin is a local, single-user reading workspace for immutable PDF and web snapshots. It keeps source material and annotations together without adding summaries, chat, or automatic knowledge extraction.

## What works

- Import a public PDF or HTML URL from the Library.
- Preserve PDFs exactly and render them with a selectable PDF.js text layer.
- Extract public articles into a quiet reader view and archive their images locally.
- Save text highlights with optional Thesis, My thought, Application, and Concepts fields.
- Reuse a concept across documents and review all of its source contexts on one page.
- Restore reading progress, notes, concepts, and highlights after restarting the app.

Imported data lives in `./data` by default and is intentionally excluded from Git.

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

- `data/knowledge.sqlite` contains document metadata, progress, highlights, and concepts.
- `data/blobs/` is a SHA-256-addressed store for PDFs, HTML snapshots, and images.
- Re-importing a ready URL opens the existing immutable snapshot. Re-importing a failed URL retries it.
- Defaults are 100 MiB per PDF, 10 MiB per HTML response, 25 MiB per asset, and 200 MiB of assets per document. Override them with the variables in `.env.example`.
- Only public HTTP(S) URLs are accepted. Private network targets, authenticated pages, paywalls, scanned-PDF OCR, interactive embeds, and source refresh are intentionally unsupported in this MVP.

## Verification

```bash
npm test
npm run typecheck
npm run build
```

The test suite covers URL security rules, HTML extraction and sanitization, selectors, SQLite persistence, reading progress, and cross-document concept aggregation. The application has also been smoke-tested with an arXiv paper and a static public essay in the local browser.

## Architecture

- Next.js App Router and TypeScript provide the UI and REST route handlers.
- Node's built-in SQLite driver runs versioned migrations in `lib/db/migrations.ts`.
- `lib/import/` contains URL validation, bounded downloads, Readability extraction, asset localization, and the Chromium fallback.
- Highlights use renderer-neutral selectors: block/offset plus quote context for HTML, and page-relative geometry plus exact text for PDF.
- The browser reads and writes through `/api`; no source or annotation data is stored in browser storage. This keeps a future hosted or native Apple client possible without changing the core data model.

## Next ideas (not implemented)

### End-of-reading reflection

After finishing a document or chapter, Margin should offer a short optional reflection rather than an automatic summary. The goal is to capture the reader's own synthesis: what mattered, what changed or became clearer, unresolved questions, possible applications, and whether they would return to the source. This should become a first-class, versioned object attached to a document or chapter—not a loose chat transcript.

### Memory and Anki

Margin should eventually help turn selected knowledge into recall practice. The first integration path is an explicit export of user-approved prompts/cards to Anki. A later alternative is an in-app spaced-repetition layer, but it should retain source provenance and avoid automatically turning every highlight into a card. The key design question is how to support recall and application, not merely definition memorization.
