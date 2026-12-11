import { DAILY_READING_PAGE_LIMIT } from '../../constants/reading';
import { sameBook, type BookSearchResult } from '../../types/book';
import type { ParticipantBook } from '../../types/readingLog';

type LogBookInput = {
  selectedBook: Pick<
    BookSearchResult,
    'libraryBookId' | 'pageCount' | 'volume' | 'ebook' | 'readerPages'
  > | null;
  readPages: string;
};

export function readingLogInputError(
  books: LogBookInput[],
  totalPages: number,
  currentBook: Pick<ParticipantBook, 'libraryBookId' | 'remainingPages' | 'volume'> | null,
): string {
  if (totalPages > DAILY_READING_PAGE_LIMIT) {
    return `1일 최대 인정 독서량은 ${DAILY_READING_PAGE_LIMIT}쪽입니다. 입력한 쪽수를 줄여 주세요.`;
  }

  for (const [index, { selectedBook, readPages }] of books.entries()) {
    const label = `책 ${index + 1}`;
    if (!selectedBook) return `${label}의 도서를 검색해 선택해 주세요.`;
    const pages = Number(readPages);
    if (!Number.isInteger(pages) || pages < 1)
      return `${label}에 오늘 읽은 쪽수를 1 이상의 정수로 입력해 주세요.`;
    if (selectedBook.ebook && !selectedBook.pageCount)
      return `${label}은 전자책입니다. 전자책 뷰어에 표시된 전체 쪽수를 입력해 주세요.`;
    if (selectedBook.readerPages && !selectedBook.pageCount)
      return `${label}은 도서관 목록에 쪽수가 없습니다. 책의 마지막 쪽 번호를 전체 쪽수로 입력해 주세요.`;
    const limit =
      currentBook && sameBook(currentBook, selectedBook)
        ? currentBook.remainingPages
        : selectedBook.pageCount;
    if (!limit || limit < 1)
      return `${label}에 기록할 수 있는 쪽수가 없습니다. 다른 도서를 선택해 주세요.`;
    if (pages > limit)
      return `${label}에 기록할 수 있는 쪽수는 최대 ${limit.toLocaleString()}쪽입니다.`;
  }
  return '';
}
