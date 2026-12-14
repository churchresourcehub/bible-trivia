# Question bank spec

The player is a seminary-trained pastor who wants to rebuild recall of what the Bible actually says: names, places,
sequences, numbers, who said what, where things are found. Not interpretation, not theology, not scholarship debates.
Every question must have one answer that is settled by the plain text of the Protestant canon (66 books).

## File format

A JSON array of objects, nothing else in the file:

```json
{
  "id": "gen-014",
  "q": "Which of Jacob's sons proposed selling Joseph to the Ishmaelites instead of killing him?",
  "a": "Judah",
  "d": ["Reuben", "Simeon", "Levi"],
  "ref": "Genesis 37:26-27",
  "book": "Genesis",
  "cat": "people",
  "diff": 2,
  "note": "Reuben had earlier argued for the pit, meaning to rescue him later."
}
```

- `id`: file prefix plus a running number, unique.
- `q`: the question. It must be answerable from memory WITHOUT seeing the options (the app has a recall mode with no
  options shown). Never "Which of the following...", never "All of these except...".
- `a`: the correct answer. Short: a name, place, number or brief phrase, 1 to 6 words.
- `d`: exactly 3 wrong answers. Same kind of thing as the answer, same length and register, genuinely tempting to
  someone who half-remembers (people from the same story or era, nearby numbers, neighbouring places). None of them
  may be arguably correct.
- `ref`: chapter and verse with the full book name, e.g. "1 Samuel 17:40". Must really support the answer.
- `book`: the full book name exactly as in the standard Protestant list ("Song of Solomon", "1 Samuel", "Psalms",
  "Revelation").
- `cat`: one of `people`, `places`, `events`, `numbers`, `sayings` (who said it, finish the line, to whom),
  `law-worship` (laws, feasts, offerings, tabernacle, temple, priesthood), `objects` (things, animals, plants, terms),
  `structure` (where something is found, what a book contains, order of material).
- `diff`: 1 to 4.
  - 1 = any churchgoer knows it (Noah's ark, David and Goliath). AT MOST 5% of your questions.
  - 2 = a regular Bible reader knows it. About 25%.
  - 3 = a seminary graduate should know it but may have let it slip. About 40%.
  - 4 = detail most pastors would have to look up (minor figures, exact numbers, obscure places, which chapter). About 30%.
- `note`: optional, at most 25 words, one plain factual sentence adding context. No preaching, no application.

## Rules

1. Accuracy over everything. Before you keep a question, recall the passage and confirm the answer and the reference.
   If you are not certain of a detail, drop the question. A wrong answer key is the worst possible outcome.
2. Text, not tradition or scholarship. No disputed authorship or dating, no "tradition holds". Where parallel
   accounts differ (the Gospels, Kings vs Chronicles, lists of the Twelve), name the book in the question:
   "According to Matthew, ...".
3. Names as spelled in the NRSV. Do not depend on one translation's wording for the answer. For `sayings`
   questions quote only a short familiar phrase (under 15 words).
4. No em dashes anywhere. The correct answer must not be longer, more precise or more polished than the distractors.
5. No two questions testing the same fact. No question whose answer is given away by another question's wording.
6. No questions built on partial lists ("Which of these is a fruit of the Spirit?"). Ask for the count, the first,
   the last, the one that follows, or a specific member identified by a fact.
7. Spread across the whole of each book: beginnings, middles and ends, famous and neglected chapters alike.
   Vary `cat`. Do not let one category pass 30% of the file.
8. Plain wording. No trick questions, no jokes, no "interestingly".

When done, check the file parses (`node -e "JSON.parse(require('fs').readFileSync(FILE,'utf8'))"`), then reread the
whole file once as a hostile fact checker and delete or fix anything doubtful. Report only: the count per book and
per difficulty, and any facts you were unsure about and removed.

## Second and later rounds

When adding to a section that already has a file:

- Read the existing file(s) for your books first. Do not test any fact they already test, even reworded, and do not
  reuse a question whose answer an existing question's wording gives away.
- Write to a NEW file; never edit an existing one. Continue each id prefix from the next free number
  (if `gen-080` is the highest, start at `gen-081`).
- Go where the first round did not: chapters and figures it skipped, the second half of long books, lists, speeches,
  genealogies, itineraries, lesser-known laws and oracles.
- Difficulty mix for added rounds: level 1 about 12% (the bank is short of them: well-known stories asked plainly,
  still answerable without options), level 2 about 28%, level 3 about 35%, level 4 about 25%.

## Chapter and verse

Never ask for a chapter or verse number (or which psalm) in a level 1 or level 2 question. Such questions are level 3
or 4 only, and the app hides them from the Beginner and Easy settings. The build enforces this.

## Namesake words

Words in `words.json` are 4 to 7 letters. Nothing longer.
