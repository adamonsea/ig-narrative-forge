/** Where a story sent to publish has got to, in the owner's words. Pure rules (tested in writingProgress.test.ts). */
export const LONG_PIECE_WORDS = 1500;
export const LONG_PIECE_NOTE = 'Long reports take a little longer';

export interface WritingState { state: 'waiting' | 'writing' | 'failed'; label: string; note?: string }

export function writingState(item: { status: string; error_message?: string | null | undefined; word_count?: number | null | undefined }): WritingState {
  const long = (item.word_count ?? 0) >= LONG_PIECE_WORDS;
  const note = long ? { note: LONG_PIECE_NOTE } : {};
  if (item.status === 'processing') return { state: 'writing', label: 'Writing', ...note };
  // A failed attempt goes back to waiting with its error kept; the raw error is never shown.
  if (item.status === 'failed' || item.error_message) return { state: 'failed', label: "Couldn't write this story yet." };
  return { state: 'waiting', label: 'Waiting to be written', ...note };
}
