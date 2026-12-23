/** An invented two-verse Bible behind the public Bible routes, for client tests. */
const verses = [
  { verse: 1, text: "Alpha is the first.", headings: ["A synthetic heading"], italics: [{ start: 6, end: 8 }] },
  { verse: 2, text: "Beta follows alpha.", headings: null, italics: null },
];
const answers: Record<string, (query: URLSearchParams) => unknown> = {
  versions: () => ({ languages: [{ code: "en", name: "English", versions: [{ code: "KJV", name: "Synthetic version", licenseName: "Synthetic licence",
    licenseUrl: "https://example.invalid/licence", attributionText: "Invented for tests", status: "published" }] }] }),
  books: (query) => query.get("version") === "KJV" ? { version: "KJV", books: [{ code: "PSA", name: "Psalms", chapters: Array.from({ length: 150 }, (_, i) => i + 1) },
    { code: "JHN", name: "John", chapters: Array.from({ length: 21 }, (_, i) => i + 1) }] } : undefined,
  chapter: (query) => query.get("book") === "JHN" && query.get("chapter") === "1"
    ? { version: "KJV", book: "JHN", bookName: "John", chapter: 1, verses, previous: { book: "PSA", chapter: 150 }, next: null } : undefined,
  verses: (query) => {
    const [, , first] = query.get("start")!.split("."), [, , last] = query.get("end")!.split(".");
    const found = verses.filter((row) => row.verse >= Number(first) && row.verse <= Number(last));
    return found.length ? { version: "KJV", verses: found.map((row) => ({ book: "JHN", chapter: 1, ...row })) } : undefined;
  },
  search: (query) => {
    const hits = [{ book: "JHN", chapter: 1, verse: 1, snippet: "Alpha is the first.", marks: [[0, 5]] }, { book: "JHN", chapter: 1, verse: 2, snippet: "Beta follows alpha.", marks: [[13, 18]] }];
    const from = query.get("after") ? 1 : 0, limit = Number(query.get("limit") ?? 20);
    return { version: "KJV", total: hits.length, items: hits.slice(from, from + limit), next: from + limit < hits.length ? "2.1.1" : null };
  },
};

export function syntheticBibleFetch() {
  return (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "https://harvest.example.invalid");
    const body = answers[url.pathname.replace("/api/bible/", "")]?.(url.searchParams);
    return body === undefined ? new Response(null, { status: 404 }) : Response.json(body);
  }) as typeof fetch;
}
