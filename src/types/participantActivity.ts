import type {
  ActivityBook,
  ActivityLog,
  ActivityLogStatus,
  ParticipantActivity,
} from '../api/adminParticipantActivityApi';
import {
  compareBy,
  orderValue,
  timeValue,
  type SortState,
  type SortValue,
} from '../components/admin/table/sorting';

export const ACTIVITY_LOG_STATUS_LABELS: Record<ActivityLogStatus, string> = {
  SUBMITTED: '검토 대기',
  APPROVED: '승인',
  REJECTED: '반려',
};

/** 이력 표의 열. 앞 다섯 열은 같은 책끼리 병합하고, 뒤 세 열은 일지마다 표시합니다. */
export const ACTIVITY_COLUMNS = {
  title: '도서명',
  author: '저자',
  publisher: '출판사',
  approved: '승인 / 전체',
  review: '서평',
  submittedAt: '제출 일시',
  pages: '쪽수',
  status: '일지 상태',
} as const;
export type ActivityColumn = keyof typeof ACTIVITY_COLUMNS;
export type ActivitySort = SortState<ActivityColumn>;
export const DEFAULT_ACTIVITY_SORT: ActivitySort = {
  column: 'submittedAt',
  direction: 'descending',
};
const BOOK_COLUMNS: readonly ActivityColumn[] = [
  'title',
  'author',
  'publisher',
  'approved',
  'review',
];

export type ActivityBookEntry = { log: ActivityLog; readPages: number };
export type ActivityBookGroup = {
  key: string;
  title: string;
  book: ActivityBook | undefined;
  entries: ActivityBookEntry[];
};

/** 서평은 승인 여부만 봅니다. */
export function isReviewApproved(book: ActivityBook | undefined) {
  return book?.reviewState === 'VERIFIED';
}

/**
 * 서평은 책당 한 번이므로 독서일지를 책별로 묶습니다.
 * 한 일지에 여러 책이 있으면 책마다 그 책의 쪽수로 나뉘어 들어갑니다.
 */
export function groupLogsByBook(activity: ParticipantActivity): ActivityBookGroup[] {
  const books = new Map(activity.books.map((book) => [book.participantBookId, book]));
  const groups = new Map<string, ActivityBookGroup>();
  for (const log of activity.logs) {
    for (const line of log.books) {
      const id = line.participantBookId;
      const key = id === null ? 'title:' + line.bookTitle : String(id);
      let group = groups.get(key);
      if (!group) {
        const book = id === null ? undefined : books.get(id);
        group = { key, title: book?.bookTitle ?? line.bookTitle, book, entries: [] };
        groups.set(key, group);
      }
      group.entries.push({ log, readPages: line.readPages });
    }
  }
  return [...groups.values()];
}

const STATUS_ORDER: readonly ActivityLogStatus[] = ['SUBMITTED', 'REJECTED', 'APPROVED'];

function bookValue(group: ActivityBookGroup, column: ActivityColumn): SortValue {
  const { book } = group;
  if (column === 'title') return group.title;
  if (column === 'author') return book?.author;
  if (column === 'publisher') return book?.publisher;
  if (column === 'approved') return book?.approvedReadPages;
  return isReviewApproved(book) ? 1 : 0;
}

function entryValue(entry: ActivityBookEntry, column: ActivityColumn): SortValue {
  if (column === 'submittedAt') return timeValue(entry.log.submittedAt);
  if (column === 'pages') return entry.readPages;
  return orderValue(STATUS_ORDER, entry.log.status);
}

/**
 * 책 열로 정렬하면 책 묶음의 순서를, 일지 열로 정렬하면 묶음 안의 일지 순서와
 * (묶음 첫 일지 기준) 묶음 순서를 바꿉니다. 같은 값은 최근 제출 순으로 고정합니다.
 */
export function sortActivityGroups(groups: ActivityBookGroup[], sort: ActivitySort) {
  const latestFirst = (a: ActivityBookEntry, b: ActivityBookEntry) =>
    compareBy(timeValue(a.log.submittedAt), timeValue(b.log.submittedAt), 'descending') ||
    b.log.readingLogId - a.log.readingLogId;
  const byBook = BOOK_COLUMNS.includes(sort.column);
  const sorted = groups.map((group) => ({
    ...group,
    entries: [...group.entries].sort((a, b) =>
      byBook
        ? latestFirst(a, b)
        : compareBy(entryValue(a, sort.column), entryValue(b, sort.column), sort.direction) ||
          latestFirst(a, b),
    ),
  }));
  return sorted.sort(
    (a, b) =>
      (byBook
        ? compareBy(bookValue(a, sort.column), bookValue(b, sort.column), sort.direction)
        : compareBy(
            entryValue(a.entries[0], sort.column),
            entryValue(b.entries[0], sort.column),
            sort.direction,
          )) || latestFirst(a.entries[0], b.entries[0]),
  );
}
