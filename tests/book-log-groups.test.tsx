import { describe, expect, it } from 'vitest';
import {
  prepareLogQueue,
  uniqueGroupLogs,
} from '../src/components/admin/readingLogs/bookLogGroups';
import { INITIAL_LOG_SEARCH } from '../src/components/admin/readingLogs/readingLogTable';
import {
  readLogListState,
  writeLogListState,
} from '../src/components/admin/readingLogs/readingLogParams';
import type {
  AdminReadingLogBookResponse as Book,
  AdminReadingLogResponse as Log,
} from '../src/types/adminReadingLogApi';

function book(
  libraryBookId: number,
  reviewVerified: boolean,
  submittedReadPages: number,
  title = '1984',
  participantBookId: number | null = null,
): Book {
  return {
    libraryBookId,
    readingLogBookId: 100 + libraryBookId,
    participantBookId,
    reviewVerified,
    bookTitle: title,
    submittedReadPages,
    author: null,
    publisher: null,
    isbn: null,
    coverImageUrl: null,
    totalBookPages: 300,
    existingApprovedReadPages: 12,
    expectedApprovedReadPages: 12 + submittedReadPages,
    remainingPagesAfterApproval: 288 - submittedReadPages,
    completedAfterApproval: false,
    pageExceeded: false,
    warningMessage: null,
    displayOrder: 1,
  };
}
function log(id: number, participant: number, books: Book[]): Log {
  const date = '2026-12-' + String(id).padStart(2, '0') + 'T13:00:00';
  return {
    readingLogId: id,
    participationId: participant,
    userId: participant,
    userName: '박다온',
    studentNo: String(participant),
    eventId: 9,
    eventTitle: '실습',
    courseId: 1,
    courseName: '하프 코스',
    readingDate: date.slice(0, 10),
    totalReadPages: books.reduce((sum, b) => sum + b.submittedReadPages, 0),
    convertedDistanceMeter: 0,
    status: 'SUBMITTED',
    adminComment: null,
    reviewedAt: null,
    createdAt: date,
    updatedAt: date,
    books,
    recommendedRejectReasons: [],
  };
}

describe('학생·도서별 독서일지 집계', () => {
  const sample = [12, 16, 18, 20].map((n, i) => log(i + 1, 24, [book(1, true, n, '1984', 12)]));
  const mixed = log(5, 25, [book(1, false, 11), book(2, true, 7, '모순', 13)]);
  it('같은 학생과 승인 도서의 4일지를 모으고 다른 학생·다른 판본의 동명 도서는 구분한다', () => {
    const queue = prepareLogQueue(
      [...sample, mixed, log(6, 24, [book(3, false, 9)])],
      INITIAL_LOG_SEARCH,
    );
    expect(queue.counts).toEqual({ all: 6, verified: 5, unverified: 2 });
    expect(queue.groups).toHaveLength(4);
    expect(queue.groups.find((group) => group.key === '24/participant:12')).toMatchObject({
      pages: 66,
      latestSubmission: sample[3].createdAt,
    });
    expect(
      queue.groups
        .find((group) => group.key === '24/participant:12')
        ?.logs.map(({ pages }) => pages),
    ).toEqual([12, 16, 18, 20]);
    expect(queue.groupLogs).toHaveLength(6);
  });
  it('미확인 필터는 해당 책만 보이고 다책 일지의 상세·선택 승인 대상은 한 건이다', () => {
    const another = log(6, 25, [book(1, false, 12), book(3, false, 5, '새 책')]);
    const queue = prepareLogQueue([...sample, mixed, another], INITIAL_LOG_SEARCH, 'unverified');
    expect(queue.counts).toEqual({ all: 6, verified: 5, unverified: 2 });
    expect(queue.groupLogs.map((item) => item.readingLogId)).toEqual([5, 6]);
    expect(queue.groups.map((group) => group.bookTitle)).toEqual(['1984', '새 책']);
    expect(uniqueGroupLogs(queue.groups.slice(0, 1))).toHaveLength(2);
    expect(queue.logs.map((item) => item.readingLogId)).toEqual([5, 6]);
  });
  it('둘째 책으로 검색했을 때 다른 책은 숨기고 전체 원본 일지는 보존한다', () => {
    const queue = prepareLogQueue([...sample, mixed], { ...INITIAL_LOG_SEARCH, query: '모순' });
    expect(queue.groups).toHaveLength(1);
    expect(queue.groups[0]).toMatchObject({ bookTitle: '모순', pages: 7 });
    expect(queue.logs[0]).toBe(mixed);
    expect(queue.logs[0].books).toHaveLength(2);
    expect(queue.counts).toEqual({ all: 1, verified: 1, unverified: 0 });
  });
  it('날짜·페이지 경계에서 한 도서 그룹을 쪼개지 않으며 필터를 주소에서 복원한다', () => {
    const queue = prepareLogQueue(
      [...sample, mixed],
      { ...INITIAL_LOG_SEARCH, from: '2026-12-02', to: '2026-12-04' },
      'verified',
    );
    expect(queue.groups).toHaveLength(1);
    expect(uniqueGroupLogs(queue.groups.slice(0, 1)).map((item) => item.readingLogId)).toEqual([
      2, 3, 4,
    ]);
    const params = new URLSearchParams('status=ALL&review=verified&view=logs&page=2');
    expect(writeLogListState(params, readLogListState(params)).toString()).toBe(
      'status=ALL&view=logs&review=verified&page=2',
    );
  });
});
