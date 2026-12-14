// The 66 books: canon order, chapter counts, section. Shared by the app (browser) and build.js (node).
(function (root) {
  const sections = [
    { name: 'Pentateuch', short: 'Law', color: '#8a5a2b' },
    { name: 'History', short: 'History', color: '#a33b2a' },
    { name: 'Poetry & Wisdom', short: 'Wisdom', color: '#94700a' },
    { name: 'Major Prophets', short: 'Major', color: '#2f6f5e' },
    { name: 'Minor Prophets', short: 'Minor', color: '#3f7482' },
    { name: 'Gospels', short: 'Gospels', color: '#2d4f8a' },
    { name: 'Acts & Paul', short: 'Paul', color: '#6b3f7a' },
    { name: 'Letters & Revelation', short: 'Letters', color: '#7a2f4f' },
  ];
  const raw = [
    ['Genesis', 50, 0], ['Exodus', 40, 0], ['Leviticus', 27, 0], ['Numbers', 36, 0], ['Deuteronomy', 34, 0],
    ['Joshua', 24, 1], ['Judges', 21, 1], ['Ruth', 4, 1], ['1 Samuel', 31, 1], ['2 Samuel', 24, 1],
    ['1 Kings', 22, 1], ['2 Kings', 25, 1], ['1 Chronicles', 29, 1], ['2 Chronicles', 36, 1],
    ['Ezra', 10, 1], ['Nehemiah', 13, 1], ['Esther', 10, 1],
    ['Job', 42, 2], ['Psalms', 150, 2], ['Proverbs', 31, 2], ['Ecclesiastes', 12, 2], ['Song of Solomon', 8, 2],
    ['Isaiah', 66, 3], ['Jeremiah', 52, 3], ['Lamentations', 5, 3], ['Ezekiel', 48, 3], ['Daniel', 12, 3],
    ['Hosea', 14, 4], ['Joel', 3, 4], ['Amos', 9, 4], ['Obadiah', 1, 4], ['Jonah', 4, 4], ['Micah', 7, 4],
    ['Nahum', 3, 4], ['Habakkuk', 3, 4], ['Zephaniah', 3, 4], ['Haggai', 2, 4], ['Zechariah', 14, 4], ['Malachi', 4, 4],
    ['Matthew', 28, 5], ['Mark', 16, 5], ['Luke', 24, 5], ['John', 21, 5],
    ['Acts', 28, 6], ['Romans', 16, 6], ['1 Corinthians', 16, 6], ['2 Corinthians', 13, 6], ['Galatians', 6, 6],
    ['Ephesians', 6, 6], ['Philippians', 4, 6], ['Colossians', 4, 6], ['1 Thessalonians', 5, 6],
    ['2 Thessalonians', 3, 6], ['1 Timothy', 6, 6], ['2 Timothy', 4, 6], ['Titus', 3, 6], ['Philemon', 1, 6],
    ['Hebrews', 13, 7], ['James', 5, 7], ['1 Peter', 5, 7], ['2 Peter', 3, 7], ['1 John', 5, 7], ['2 John', 1, 7],
    ['3 John', 1, 7], ['Jude', 1, 7], ['Revelation', 22, 7],
  ];
  const books = raw.map(([name, ch, sec]) => ({ name, ch, sec }));

  // Stops along the Road: a book, or a few short books together.
  const units = [
    ['Genesis'], ['Exodus'], ['Leviticus', 'Numbers'], ['Deuteronomy'],
    ['Joshua'], ['Judges', 'Ruth'], ['1 Samuel'], ['2 Samuel'], ['1 Kings'], ['2 Kings'],
    ['1 Chronicles', '2 Chronicles'], ['Ezra', 'Nehemiah', 'Esther'],
    ['Job'], ['Psalms'], ['Proverbs', 'Ecclesiastes', 'Song of Solomon'],
    ['Isaiah'], ['Jeremiah', 'Lamentations'], ['Ezekiel'], ['Daniel'],
    ['Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah'],
    ['Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi'],
    ['Matthew'], ['Mark'], ['Luke'], ['John'],
    ['Acts'], ['Romans'], ['1 Corinthians', '2 Corinthians'],
    ['Galatians', 'Ephesians', 'Philippians', 'Colossians'],
    ['1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon'],
    ['Hebrews'], ['James', '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude'], ['Revelation'],
  ].map((bs) => {
    const name = bs.length === 1 ? bs[0]
      : bs.length === 2 ? bs.join(' & ').replace(/^1 (\w+) & 2 \1$/, '1 & 2 $1')
      : bs[0] + ' to ' + bs[bs.length - 1];
    return { name, books: bs, sec: books.find((b) => b.name === bs[0]).sec };
  });

  const out = { sections, books, units };
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
  else root.BT_BOOKS = out;
})(typeof window !== 'undefined' ? window : globalThis);
