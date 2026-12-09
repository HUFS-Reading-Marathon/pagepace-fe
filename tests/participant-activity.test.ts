import { describe, expect, it } from 'vitest';
import type { ParticipantActivity } from '../src/api/adminParticipantActivityApi';
import {
  groupLogsByBook,
  sortActivityGroups,
  DEFAULT_ACTIVITY_SORT,
} from '../src/types/participantActivity';

const book = (id: number, title: string, approved: number, verified: boolean) => ({
  participantBookId: id,
  bookTitle: title,
  author: '저자' + id,
  publisher: '출판사',
  callNo: null,
  totalBookPages: 300,
  approvedReadPages: approved,
  pendingReadPages: 0,
  completed: false,
  logCount: 0,
  reviewState: verified ? ('VERIFIED' as const) : ('NOT_SUBMITTED' as const),
  reviewSubmittedAt: null,
  reviewVerifiedAt: null,
  reviewVerifiedBy: null,
});
const log = (id: number, submittedAt: string, lines: [number, string, number][]) => ({
  readingLogId: id,
  readingDate: submittedAt.slice(0, 10),
  submittedAt,
  status: 'APPROVED' as const,
  totalReadPages: lines.reduce((sum, [, , pages]) => sum + pages, 0),
  reviewedAt: null,
  reviewedBy: null,
  adminComment: null,
  viaBookRequest: false,
  books: lines.map(([participantBookId, bookTitle, readPages]) => ({
    participantBookId,
    bookTitle,
    readPages,
    totalBookPages: 300,
  })),
});

const activity = {
  books: [book(1, '가 책', 120, true), book(2, '나 책', 40, false)],
  logs: [
    log(3, '2026-11-20T10:00:00', [[2, '나 책', 40]]),
    log(2, '2026-11-10T10:00:00', [
      [1, '가 책', 70],
      [2, '나 책', 0],
    ]),
    log(1, '2026-11-01T10:00:00', [[1, '가 책', 50]]),
  ],
} as unknown as ParticipantActivity;

describe('참가자 이력 표', () => {
  it('일지를 책별로 묶고 여러 책이 든 일지는 책마다 그 책의 쪽수로 나눈다', () => {
    const groups = groupLogsByBook(activity);
    expect(groups.map((g) => [g.title, g.entries.map((e) => e.readPages)])).toEqual([
      ['나 책', [40, 0]],
      ['가 책', [70, 50]],
    ]);
  });

  it('책 열로 정렬하면 묶음 순서가, 일지 열로 정렬하면 묶음 안 순서도 바뀐다', () => {
    const groups = groupLogsByBook(activity);
    const byTitle = sortActivityGroups(groups, { column: 'title', direction: 'ascending' });
    expect(byTitle.map((g) => g.title)).toEqual(['가 책', '나 책']);
    const byPages = sortActivityGroups(groups, { column: 'pages', direction: 'ascending' });
    expect(byPages.map((g) => [g.title, g.entries.map((e) => e.readPages)])).toEqual([
      ['나 책', [0, 40]],
      ['가 책', [50, 70]],
    ]);
    const latest = sortActivityGroups(groups, DEFAULT_ACTIVITY_SORT);
    expect(latest[0].entries[0].log.readingLogId).toBe(3);
  });
});
