# Canon

Bible recall trivia. Static site, no dependencies, progress kept in the browser (`localStorage` key `berean-v1`, kept from the app's first name so progress carries over).

- `index.html`: shell and all CSS
- `books.js`: the 66 books, chapter counts, the eight sections, the stops on the Road
- `app.js`: question engine, spaced repetition, every game mode, progress screen
- `content/`: the source of truth for content. `NN-*.json` are question files; `groups.json`, `words.json`,
  `sequences.json` feed Fourfold, Namesake and In Order. `SPEC.md` is the writing standard.
- `build.js`: validates `content/` and writes `data.js`. Run `node build.js` after any content edit
  (`node build.js --books` also prints the count per book).

To fix a wrong or weak question: flag it in the app (Progress lists flagged ids), edit or delete it in its
`content/` file, rebuild. Keep ids stable so progress stays attached.

Run locally: `python3 -m http.server 8774` in this folder, or the `bible-trivia` preview config.
