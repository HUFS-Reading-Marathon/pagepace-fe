import type { BookSearchResult } from '../types/book';
import type { AdminReadingLogBookResponse } from '../types/adminReadingLogApi';
import { ApiError, apiRequest } from './apiClient';

async function searchLibraryCatalog(query: string, signal?: AbortSignal) {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    throw new ApiError('검색어를 입력해 주세요.', 0, 'INVALID_BOOK_QUERY');
  }

  const searchParams = new URLSearchParams({ query: normalizedQuery });
  const books = await apiRequest<BookSearchResult[]>(
    `/api/books/search?${searchParams.toString()}`,
    { method: 'GET', signal },
  );
  return books ?? [];
}

type ReviewBook = Pick<AdminReadingLogBookResponse, 'libraryBookId' | 'isbn' | 'bookTitle'>;

export async function lookupReviewBook(book: ReviewBook, signal: AbortSignal) {
  const isbn = (book.isbn ?? '').replace(/[\s-]/g, '').toUpperCase();
  if (!isbn && !book.libraryBookId) return null;
  const queries = [...new Set([isbn, book.bookTitle.trim()].filter(Boolean))];
  for (const query of queries) {
    const books = await searchLibraryCatalog(query, signal);
    if (book.libraryBookId) {
      const match = books.find((hit) => hit.libraryBookId === book.libraryBookId);
      if (match) return match;
    } else {
      const matches = books.filter((hit) => hit.isbn?.replace(/[\s-]/g, '').toUpperCase() === isbn);
      return matches.length === 1 ? matches[0] : null;
    }
  }
  return null;
}

/** 같은 ISBN의 종이책을 도서관이 소장하면 그 쪽수(전자책·쪽수 없는 세트의 한 권). */
export async function getPrintPages(isbn: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ isbn });
  return (
    (await apiRequest<number | null>('/api/books/print-pages?' + query, {
      method: 'GET',
      signal,
    })) ?? null
  );
}

export async function getBookThumbnail(isbn: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ isbn });
  const thumbnail = await apiRequest<{ thumbnailUrl: string | null }>(
    '/api/books/thumbnail?' + query,
    { method: 'GET', signal },
  );
  return thumbnail?.thumbnailUrl ?? null;
}

export async function searchBooks(query: string) {
  const books = await searchLibraryCatalog(query);

  return Promise.all(
    books.map(async (book) => {
      if (book.thumbnailUrl || !book.isbn) return book;

      try {
        return { ...book, thumbnailUrl: await getBookThumbnail(book.isbn) };
      } catch {
        return book;
      }
    }),
  );
}
