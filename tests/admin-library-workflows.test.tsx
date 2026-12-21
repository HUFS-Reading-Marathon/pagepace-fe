import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../src/api/apiClient';
import { approveAdminReadingLog, rejectAdminReadingLog } from '../src/api/adminReadingLogApi';
import { lookupReviewBook } from '../src/api/bookApi';
import NoticeBody from '../src/components/notices/NoticeBody';
import ReadingLogReviewPanel from '../src/components/admin/readingLogs/ReadingLogReviewPanel';
import type { AdminReadingLogResponse } from '../src/types/adminReadingLogApi';

vi.mock('../src/api/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/apiClient')>()),
  apiRequest: vi.fn(),
}));

const log: AdminReadingLogResponse = {
  readingLogId: 1,
  participationId: 3,
  userId: 5,
  studentNo: 'demo',
  userName: '독자',
  eventId: 1,
  eventTitle: '대회',
  courseId: 2,
  courseName: '단축',
  readingDate: '2026-11-23',
  totalReadPages: 5,
  convertedDistanceMeter: 25,
  status: 'SUBMITTED',
  adminComment: null,
  reviewedAt: null,
  createdAt: '2026-11-23T10:30:00',
  updatedAt: '2026-11-23T10:30:00',
  recommendedRejectReasons: [],
  books: [
    {
      readingLogBookId: 2,
      libraryBookId: 123,
      bookTitle: '예시',
      author: null,
      publisher: null,
      isbn: null,
      coverImageUrl: null,
      totalBookPages: 25,
      submittedReadPages: 5,
      existingApprovedReadPages: 0,
      expectedApprovedReadPages: 5,
      remainingPagesAfterApproval: 20,
      completedAfterApproval: false,
      pageExceeded: false,
      warningMessage: null,
      displayOrder: 1,
    },
  ],
};
function renderLog(item: AdminReadingLogResponse) {
  return renderToStaticMarkup(
    <ReadingLogReviewPanel
      log={item}
      disabled={false}
      onApprove={async () => true}
      onReject={async () => true}
    />,
  );
}
describe('사서의 일지 처리와 공지 서식', () => {
  it('체크박스 없이 승인·반려할 수 있고 해당 서지 상세를 연다', () => {
    const html = renderLog(log);
    expect(html).toContain('https://lib.hufs.ac.kr/global/search/i-discovery/123');
    expect(html).toContain('>승인</button>');
    expect(html).toContain('>반려</button>');
    expect(html).not.toContain('checkbox');
    expect(renderLog({ ...log, status: 'APPROVED' })).not.toContain('>승인</button>');
  });
  it('서지번호가 없는 이전 기록은 도서관 검색으로 연결한다', () => {
    const html = renderLog({
      ...log,
      books: log.books.map((book) => ({ ...book, libraryBookId: null })),
    });
    expect(html).toContain('https://lib.hufs.ac.kr/global/search/i-discovery?ALL=');
  });
  it('같은 ISBN의 다른 판본은 건너뛰고 저장된 서지번호와 일치하는 결과를 사용한다', async () => {
    const request = vi.mocked(apiRequest);
    const isbn = '9788936434595';
    const match = { libraryBookId: 123, isbn, callNo: '895.135 H231ca' };
    request.mockResolvedValueOnce([{ ...match, libraryBookId: 456 }]);
    request.mockResolvedValueOnce([match]);
    const signal = new AbortController().signal;
    await expect(
      lookupReviewBook({ libraryBookId: 123, isbn, bookTitle: '채식주의자' }, signal),
    ).resolves.toEqual(match);
    expect(request).toHaveBeenCalledWith('/api/books/search?query=' + isbn, {
      method: 'GET',
      signal,
    });
  });
  it('서지번호가 없는 기록은 ISBN 일치 후보가 하나일 때만 보완한다', async () => {
    const book = { libraryBookId: null, isbn: '978-8936434595', bookTitle: '채식주의자' };
    const match = { libraryBookId: 123, isbn: '9788936434595' };
    const signal = new AbortController().signal;
    vi.mocked(apiRequest).mockResolvedValueOnce([match, { ...match, libraryBookId: 456 }]);
    await expect(lookupReviewBook(book, signal)).resolves.toBeNull();
    vi.mocked(apiRequest).mockResolvedValueOnce([match]);
    await expect(lookupReviewBook(book, signal)).resolves.toEqual(match);
  });
  it('일지에 기록된 메모와 해당 도서의 쪽수 초과를 검토할 수 있다', () => {
    // 기존 승인 22쪽 + 이번 5쪽 > 전체 25쪽: 남은 3쪽만 인정하도록 미리 채우고 사유도 넣어 둡니다.
    const books = log.books.map((book) => ({
      ...book,
      existingApprovedReadPages: 22,
      expectedApprovedReadPages: 27,
      pageExceeded: true,
      warningMessage: '전체 쪽수 초과',
      suggestedApprovedPages: 3,
    }));
    const html = renderLog({ ...log, books, memo: '첫째 줄\n둘째 줄' });
    expect(html).toContain('첫째 줄\n둘째 줄');
    expect(html).toContain('value="3"');
    expect(html).toContain('쪽수 초과 · 승인 후 누적 27쪽 / 전체 25쪽');
    expect(html).toMatch(/aria-checked="true"[^>]*>쪽수 조정<\/button>/);
    expect(html).toContain('안내 메일 문구');
    expect(html).toMatch(/<button[^>]*>선택대로 처리<\/button>/);
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>선택대로 처리<\/button>/);
    // 제안 없이 제출 쪽수 그대로 승인하면 전체 쪽수를 넘으므로 처리할 수 없습니다.
    const unsuggested = books.map((book) => ({ ...book, suggestedApprovedPages: undefined }));
    expect(renderLog({ ...log, books: unsuggested })).toMatch(
      /<button[^>]*disabled[^>]*>승인<\/button>/,
    );
    expect(renderLog({ ...log, books, status: 'APPROVED' })).not.toContain('전체 쪽수 초과');
  });
  it('승인과 반려에 실제 검토한 버전의 마이크로초를 보존해 보낸다', async () => {
    const expectedUpdatedAt = '2026-11-23T16:20:04.758643';
    await approveAdminReadingLog(7, expectedUpdatedAt);
    await rejectAdminReadingLog(7, { reason: ' 사유 ', expectedUpdatedAt });
    for (const [action, body] of [
      ['approve', { expectedUpdatedAt }],
      ['reject', { reason: '사유', expectedUpdatedAt }],
    ] as const) {
      expect(apiRequest).toHaveBeenCalledWith(
        '/api/admin/reading-logs/7/' + action,
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify(body) }),
      );
    }
  });
  it('공지 서식은 줄바꿈을 유지하고 작성한 문자열을 그대로 표시한다', () => {
    const html = renderToStaticMarkup(
      <NoticeBody content={'첫 줄\n\n  끝 <b>원문</b>'} color="RED" />,
    );
    expect(html).toContain('data-color="RED"');
    expect(html).toContain('첫 줄\n\n  끝 &lt;b&gt;원문&lt;/b&gt;');
  });
});
