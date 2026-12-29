// Case and accents folded, so "dienes" finds "Dieneš".
export const foldText = (text) => (text || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// Every search box matches through this; an empty query matches everything.
export const matchesSearch = (text, query) => foldText(text).includes(foldText(query).trim());
