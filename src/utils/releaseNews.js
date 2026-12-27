// Which release notes a user has not seen yet. Remembered per device as the
// date of the newest note seen (ISO dates compare correctly as strings).
export const NEWS_SEEN_KEY = 'dartlead-news-seen';

export function unseenNotes(notes, seenDate, accountCreatedAt) {
  const seen = seenDate ?? '';
  const joined = accountCreatedAt?.slice(0, 10) ?? '';
  return notes.filter(note => note.date > seen && note.date > joined);
}

export function readSeenDate() {
  try {
    return localStorage.getItem(NEWS_SEEN_KEY);
  } catch {
    // Storage blocked: "seen" could never be saved, so never pop up at all.
    return '9999-12-31';
  }
}

export function markNewsSeen(notes) {
  try {
    localStorage.setItem(NEWS_SEEN_KEY, notes[0].date);
  } catch {
    // Storage full or blocked: at worst the same news shows again next visit.
  }
}
