// How names are compared when someone searches: without case or accents, so "stefan" finds "Ștefan", "dang" finds "Đặng" and "nunez" finds "Núñez".
// The database does the same in public.search_fold (0449); keep the two alike.
const marks = /[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u064b-\u065f\u0670\u1ab0-\u1aff\u20d0-\u20ff]/g;
// Letters Unicode does not split into a letter and a mark.
const plain: Record<string, string> = { "đ": "d", "ł": "l", "ø": "o", "ħ": "h", "ŧ": "t", "ı": "i" };

export function searchFold(text: string) {
  return text.toLowerCase().normalize("NFD").replace(marks, "").replace(/[đłøħŧı]/g, (letter) => plain[letter]!);
}

/** Whether `text` contains what was typed, compared as search does. */
export const searchIncludes = (text: string, typed: string) => searchFold(text).includes(searchFold(typed.trim()));
