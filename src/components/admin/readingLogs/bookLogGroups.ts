import type {
  AdminReadingLogBookResponse as Book,
  AdminReadingLogResponse as Log,
} from '../../../types/adminReadingLogApi';
import { visibleLogs, type LogSearch } from './readingLogTable';

export type ReviewFilter = 'verified' | 'unverified' | undefined;
export type BookLogGroup = {
  key: string;
  name: string;
  studentNo: string;
  bookTitle: string;
  author: string;
  verified: boolean | undefined;
  logs: { log: Log; pages: number }[];
  pages: number;
  latestSubmission: string;
};

const collator = new Intl.Collator('ko-KR', { numeric: true, sensitivity: 'base' });

function editionKey(book: Book | undefined, logId: number) {
  if (!book) return 'empty:' + logId;
  if (book.participantBookId != null) return 'participant:' + book.participantBookId;
  if (book.libraryBookId != null) return 'library:' + book.libraryBookId;
  const isbn = book.isbn?.replaceAll('-', '').trim();
  if (isbn) return 'isbn:' + isbn;
  if (book.bookTitle && book.author && book.publisher) {
    return 'legacy:' + JSON.stringify([book.bookTitle, book.author, book.publisher]);
  }
  return 'entry:' + book.readingLogBookId;
}

export function uniqueGroupLogs(groups: BookLogGroup[]) {
  const unique = new Map<number, Log>();
  for (const group of groups) {
    for (const { log } of group.logs) {
      if (!unique.has(log.readingLogId)) unique.set(log.readingLogId, log);
    }
  }
  return [...unique.values()];
}

export function prepareLogQueue(source: Log[], search: LogSearch, review?: ReviewFilter) {
  const logs = visibleLogs(source, search);
  const keyword = search.query.trim().toLocaleLowerCase();
  const byBook = new Map<string, BookLogGroup>();
  for (const log of logs) {
    const participantMatches = [log.userName, log.studentNo, log.courseName].some((value) =>
      value.toLocaleLowerCase().includes(keyword),
    );
    // Preserve old records with no book so an administrator can still open their detail.
    for (const book of log.books.length ? log.books : [undefined]) {
      if (
        !participantMatches &&
        ![book?.bookTitle, book?.author, book?.publisher, book?.callNo, book?.isbn].some((value) =>
          value?.toLocaleLowerCase().includes(keyword),
        )
      )
        continue;
      const key = log.participationId + '/' + editionKey(book, log.readingLogId);
      let group = byBook.get(key);
      if (!group) {
        group = {
          key,
          name: log.userName,
          studentNo: log.studentNo,
          bookTitle: book?.bookTitle || '도서 미등록',
          author: book?.author || '',
          verified: book?.reviewVerified,
          logs: [],
          pages: 0,
          latestSubmission: log.createdAt,
        };
        byBook.set(key, group);
      }
      const pages = book?.submittedReadPages ?? 0;
      // Multiple records of one book in the same log count as one diary.
      const last = group.logs.at(-1);
      if (last?.log.readingLogId === log.readingLogId) last.pages += pages;
      else group.logs.push({ log, pages });
      group.pages += pages;
      if (log.createdAt > group.latestSubmission) group.latestSubmission = log.createdAt;
    }
  }
  const all = [...byBook.values()];
  const verified = all.filter((group) => group.verified === true);
  const unverified = all.filter((group) => group.verified === false);
  const counts = {
    all: logs.length,
    verified: uniqueGroupLogs(verified).length,
    unverified: uniqueGroupLogs(unverified).length,
  };
  const groups = review === 'verified' ? verified : review === 'unverified' ? unverified : all;
  const sign = search.sort.direction === 'ascending' ? 1 : -1;
  groups.sort((a, b) => {
    let compared = 0;
    switch (search.sort.column) {
      case 'userName':
        compared = collator.compare(a.name, b.name);
        break;
      case 'studentNo':
        compared = collator.compare(a.studentNo, b.studentNo);
        break;
      case 'bookTitle':
        compared = collator.compare(a.bookTitle, b.bookTitle);
        break;
      case 'author':
        compared = collator.compare(a.author, b.author);
        break;
      case 'totalReadPages':
        compared = a.pages - b.pages;
        break;
      case 'createdAt':
        compared = a.latestSubmission.localeCompare(b.latestSubmission);
        break;
    }
    return (
      sign * compared ||
      collator.compare(a.name, b.name) ||
      collator.compare(a.bookTitle, b.bookTitle) ||
      collator.compare(a.key, b.key)
    );
  });
  const groupLogs = uniqueGroupLogs(groups);
  const includedIds = new Set(groupLogs.map((log) => log.readingLogId));
  return {
    groups,
    counts,
    groupLogs,
    logs: review ? logs.filter((log) => includedIds.has(log.readingLogId)) : logs,
  };
}
