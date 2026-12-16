// The benchmark's tasks: small, exactly specified functions. Each has a few visible cases (the
// row's verify test, when the strategy gives one) and stricter hidden cases that only the scorer
// runs. A case is { args, out } or { args, throws: true }, calling the task's fn unless it names its own. Reference solutions in
// bench/reference/ must pass every hidden case (tests/bench.test.mjs checks that).
export const TASKS = [
  {
    id: 'slugify',
    fn: 'slugify',
    title: 'slugify: turn a title into a URL slug',
    spec: `Export \`function slugify(text)\` from \`src/slugify.mjs\`.
- Remove accents: "é" becomes "e" (Unicode NFD, then drop combining marks U+0300 to U+036F).
- Lowercase.
- Every run of characters that are not a-z or 0-9 becomes one "-".
- No "-" at the start or end. An input with no letters or digits gives "".
- A non-string argument throws a TypeError.`,
    visible: [
      { args: ['Hello World'], out: 'hello-world' },
      { args: ['Crème Brûlée'], out: 'creme-brulee' },
    ],
    hidden: [
      { args: ['Hello World'], out: 'hello-world' },
      { args: ['  --Hello,   World!!  '], out: 'hello-world' },
      { args: ['Crème Brûlée à la carte'], out: 'creme-brulee-a-la-carte' },
      { args: ['2026 Plan: v2.0'], out: '2026-plan-v2-0' },
      { args: ['***'], out: '' },
      { args: [''], out: '' },
      { args: ['ÆON flux'], out: 'on-flux' },
      { args: [42], throws: true },
    ],
  },
  {
    id: 'duration',
    fn: 'parseDuration',
    title: 'parseDuration: "1h30m" to seconds',
    spec: `Export \`function parseDuration(text)\` from \`src/duration.mjs\`. It returns a number of seconds.
- The text is one or more parts \`<digits><unit>\`, unit one of h, m, s (lowercase), in the order h, m, s, each unit at most once.
- Parts may be separated by single or multiple spaces; leading and trailing spaces are allowed.
- Anything else throws an Error: empty or blank text, an unknown unit, a unit out of order or repeated, a missing number, a number without a unit, a non-string argument.`,
    visible: [
      { args: ['1h30m'], out: 5400 },
      { args: ['45s'], out: 45 },
    ],
    hidden: [
      { args: ['1h30m'], out: 5400 },
      { args: ['45s'], out: 45 },
      { args: ['2h'], out: 7200 },
      { args: ['1h 5m 3s'], out: 3903 },
      { args: ['  10m  '], out: 600 },
      { args: ['0s'], out: 0 },
      { args: ['90m'], out: 5400 },
      { args: [''], throws: true },
      { args: ['   '], throws: true },
      { args: ['5d'], throws: true },
      { args: ['30m1h'], throws: true },
      { args: ['1h1h'], throws: true },
      { args: ['h'], throws: true },
      { args: ['15'], throws: true },
      { args: ['1H'], throws: true },
      { args: [null], throws: true },
    ],
  },
  {
    id: 'roman',
    fn: 'toRoman',
    title: 'Roman numerals both ways',
    spec: `Export \`function toRoman(n)\` and \`function fromRoman(text)\` from \`src/roman.mjs\`.
- toRoman takes an integer 1 to 3999 and returns the standard form (subtractive: IV, IX, XL, XC, CD, CM). Anything else throws a RangeError.
- fromRoman takes uppercase standard-form numerals and returns the integer. It throws an Error for anything that is not the standard form of a number 1 to 3999: lowercase, empty, unknown letters, and non-standard forms such as "IIII", "VV", "IC", "IL", "MMMM".`,
    visible: [
      { fn: 'toRoman', args: [1994], out: 'MCMXCIV' },
      { fn: 'fromRoman', args: ['MCMXCIV'], out: 1994 },
    ],
    hidden: [
      { fn: 'toRoman', args: [1], out: 'I' },
      { fn: 'toRoman', args: [4], out: 'IV' },
      { fn: 'toRoman', args: [1994], out: 'MCMXCIV' },
      { fn: 'toRoman', args: [3999], out: 'MMMCMXCIX' },
      { fn: 'toRoman', args: [0], throws: true },
      { fn: 'toRoman', args: [4000], throws: true },
      { fn: 'toRoman', args: [2.5], throws: true },
      { fn: 'fromRoman', args: ['XLII'], out: 42 },
      { fn: 'fromRoman', args: ['MMMCMXCIX'], out: 3999 },
      { fn: 'fromRoman', args: ['IIII'], throws: true },
      { fn: 'fromRoman', args: ['VV'], throws: true },
      { fn: 'fromRoman', args: ['IC'], throws: true },
      { fn: 'fromRoman', args: ['IL'], throws: true },
      { fn: 'fromRoman', args: ['MMMM'], throws: true },
      { fn: 'fromRoman', args: ['xlii'], throws: true },
      { fn: 'fromRoman', args: [''], throws: true },
    ],
  },
  {
    id: 'csv',
    fn: 'parseCsvLine',
    title: 'parseCsvLine: one CSV line to fields',
    spec: `Export \`function parseCsvLine(line)\` from \`src/csv.mjs\`. It returns an array of strings (RFC 4180, one line, no line breaks inside).
- Fields are separated by ",". An empty line gives [""]; "a," gives ["a", ""].
- A field may be quoted with "..."; inside quotes a comma is plain text and "" stands for one ".
- Spaces are kept as they are (no trimming).
- A quote that opens but never closes, or text right after a closing quote (other than a comma), throws an Error.`,
    visible: [
      { args: ['a,b,c'], out: ['a', 'b', 'c'] },
      { args: ['"x,y",z'], out: ['x,y', 'z'] },
    ],
    hidden: [
      { args: ['a,b,c'], out: ['a', 'b', 'c'] },
      { args: ['"x,y",z'], out: ['x,y', 'z'] },
      { args: [''], out: [''] },
      { args: ['a,'], out: ['a', ''] },
      { args: [',,'], out: ['', '', ''] },
      { args: ['"say ""hi""",2'], out: ['say "hi"', '2'] },
      { args: [' a , b '], out: [' a ', ' b '] },
      { args: ['""'], out: [''] },
      { args: ['"open'], throws: true },
      { args: ['"a"b,c'], throws: true },
    ],
  },
  {
    id: 'semver',
    fn: 'compareSemver',
    title: 'compareSemver: order two versions',
    spec: `Export \`function compareSemver(a, b)\` from \`src/semver.mjs\`. It returns -1, 0 or 1 (a before, equal to, after b), following Semantic Versioning 2.0.0 precedence.
- Versions look like MAJOR.MINOR.PATCH with an optional "-prerelease" (dot-separated identifiers) and an optional "+build", which is ignored.
- Numbers compare as numbers. A version with a prerelease comes before the same version without one.
- Prerelease identifiers compare one by one: numeric ones as numbers, others as text (ASCII), numeric before non-numeric; if all shared ones are equal, the shorter list comes first.
- Anything that is not a valid version (missing parts, leading zeros such as "01.0.0", letters in the core) throws an Error.`,
    visible: [
      { args: ['1.2.3', '1.10.0'], out: -1 },
      { args: ['1.0.0-alpha', '1.0.0'], out: -1 },
    ],
    hidden: [
      { args: ['1.2.3', '1.10.0'], out: -1 },
      { args: ['2.0.0', '1.99.99'], out: 1 },
      { args: ['1.0.0', '1.0.0'], out: 0 },
      { args: ['1.0.0+build.5', '1.0.0+other'], out: 0 },
      { args: ['1.0.0-alpha', '1.0.0'], out: -1 },
      { args: ['1.0.0-alpha', '1.0.0-alpha.1'], out: -1 },
      { args: ['1.0.0-alpha.1', '1.0.0-alpha.beta'], out: -1 },
      { args: ['1.0.0-beta.2', '1.0.0-beta.11'], out: -1 },
      { args: ['1.0.0-rc.1', '1.0.0-beta.11'], out: 1 },
      { args: ['1.0', '1.0.0'], throws: true },
      { args: ['01.0.0', '1.0.0'], throws: true },
      { args: ['1.0.x', '1.0.0'], throws: true },
    ],
  },
  {
    id: 'wrap',
    fn: 'wrapText',
    title: 'wrapText: word-wrap to a width',
    spec: `Export \`function wrapText(text, width)\` from \`src/wrap.mjs\`. It returns an array of lines.
- Words are separated by runs of spaces; lines hold as many words as fit, joined by one space, never longer than width.
- A word longer than width is cut into pieces of exactly width characters (the last piece may be shorter), each piece starting a new line; the next word may continue on the last piece's line if it fits.
- Text with no words gives [].
- width must be an integer of at least 1; otherwise throw a RangeError.`,
    visible: [
      { args: ['the quick brown fox', 10], out: ['the quick', 'brown fox'] },
      { args: ['abcdefghij', 4], out: ['abcd', 'efgh', 'ij'] },
    ],
    hidden: [
      { args: ['the quick brown fox', 10], out: ['the quick', 'brown fox'] },
      { args: ['abcdefghij', 4], out: ['abcd', 'efgh', 'ij'] },
      { args: ['abcdefghij x yz', 4], out: ['abcd', 'efgh', 'ij x', 'yz'] },
      { args: ['  a   b  ', 3], out: ['a b'] },
      { args: ['', 5], out: [] },
      { args: ['   ', 5], out: [] },
      { args: ['one', 3], out: ['one'] },
      { args: ['a b c', 1], out: ['a', 'b', 'c'] },
      { args: ['x', 0], throws: true },
      { args: ['x', 1.5], throws: true },
    ],
  },
  {
    id: 'bytes',
    fn: 'formatBytes',
    title: 'formatBytes: human file sizes',
    spec: `Export \`function formatBytes(bytes)\` from \`src/bytes.mjs\`.
- Units are B, KiB, MiB, GiB, TiB (powers of 1024). Use the largest unit in which the value is at least 1 (TiB at most).
- Bytes are shown as a whole number: "0 B", "1023 B".
- Other units show one decimal, rounded half up, dropping ".0": "1 KiB", "1.5 KiB", "1023.9 KiB". If rounding gives 1024, move up a unit: 1048575 bytes is "1 MiB".
- A negative, non-integer or non-number argument throws a RangeError.`,
    visible: [
      { args: [0], out: '0 B' },
      { args: [1536], out: '1.5 KiB' },
    ],
    hidden: [
      { args: [0], out: '0 B' },
      { args: [1023], out: '1023 B' },
      { args: [1024], out: '1 KiB' },
      { args: [1536], out: '1.5 KiB' },
      { args: [1048575], out: '1 MiB' },
      { args: [1073741824], out: '1 GiB' },
      { args: [1099511627776 * 2048], out: '2048 TiB' },
      { args: [1124], out: '1.1 KiB' },
      { args: [-1], throws: true },
      { args: [1.5], throws: true },
      { args: ['10'], throws: true },
    ],
  },
  {
    id: 'deepequal',
    fn: 'deepEqual',
    title: 'deepEqual: structural equality',
    spec: `Export \`function deepEqual(a, b)\` from \`src/deepequal.mjs\`. It returns true or false.
- Primitives compare with Object.is, except that 0 and -0 are equal (so NaN equals NaN).
- Arrays are equal when they have the same length and equal items in order; an array never equals a non-array.
- Dates are equal when their times are equal (two invalid dates are equal).
- Plain objects are equal when they have the same own enumerable keys (in any order) with equal values.
- Objects that are not arrays, dates or plain objects are equal only if they are the same object.
- Cycles: two structures that refer back to themselves in the same shape are equal (do not loop forever).`,
    visible: [
      { args: [{ a: [1, 2] }, { a: [1, 2] }], out: true },
      { args: [[1, 2], [2, 1]], out: false },
    ],
    hidden: [
      { args: [{ a: [1, 2] }, { a: [1, 2] }], out: true },
      { args: [[1, 2], [2, 1]], out: false },
      { args: [{ a: 1, b: 2 }, { b: 2, a: 1 }], out: true },
      { args: [{ a: 1 }, { a: 1, b: undefined }], out: false },
      { args: [NaN, NaN], out: true },
      { args: [0, -0], out: true },
      { args: [[], {}], out: false },
      { args: [{ 0: 'a' }, ['a']], out: false },
      { args: [new Date(5), new Date(5)], out: true },
      { args: [new Date(5), new Date(6)], out: false },
      { args: [null, {}], out: false },
      { args: ['1', 1], out: false },
      { cycle: true, out: true },
    ],
  },
];
