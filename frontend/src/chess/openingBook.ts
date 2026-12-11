// The opening names for the game review's book moves (lichess's list, a hashed file the browser keeps). The
// opening explorer fetches the same file under the same query key, so it's fetched once.
import { useQuery } from '@tanstack/react-query'
import bookUrl from './openings.json?url'
import type { OpeningBook } from './explorer'

export async function loadOpeningBook(): Promise<OpeningBook> {
  return (await (await fetch(bookUrl)).json()) as OpeningBook
}

/** The opening book, while `enabled`; undefined until it has come (or if it can't be fetched). */
export function useOpeningBook(enabled = true): OpeningBook | undefined {
  return useQuery({ queryKey: ['openingBook'], queryFn: loadOpeningBook, staleTime: Infinity, gcTime: Infinity, retry: 1, enabled }).data
}
