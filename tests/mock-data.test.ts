import { beforeEach, describe, expect, it } from 'vitest';
import type { ImportedReview } from '../src/api/reviewImportApi';
import { MOCK_MODE } from '../src/mocks/mockMode';
import { createMockDb, participationTotals, MOCK_ADMIN_LOGIN } from '../src/mocks/mockDb';
import { handleMockRequest, resetMockDb } from '../src/mocks/mockHandlers';

async function call(path: string, init: RequestInit & { token?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
  const response = await handleMockRequest(path, { ...init, headers });
  return { status: response.status, payload: await response.json() };
}

async function login(studentNo = MOCK_ADMIN_LOGIN) {
  const { payload } = await call('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ studentNo, password: 'any' }),
  });
  return payload.data.accessToken as string;
}

const json = (body: object): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

describe('목데이터 모드 설정', () => {
  it('환경 변수를 켜지 않으면 꺼져 있다', () => {
    expect(MOCK_MODE).toBe(false);
  });
});

describe('목데이터 초기 상태', () => {
  it('고정 시드라 몇 번을 만들어도 같은 데이터가 나온다', () => {
    expect(JSON.stringify(createMockDb())).toBe(JSON.stringify(createMockDb()));
  });

  it('행사 3개와 코스·참가자·독서일지·공지 수량, 다양한 상태를 갖춘다', () => {
    const db = createMockDb();
    expect(db.events.map((event) => event.status)).toEqual([
      'IN_PROGRESS',
      'APPLICATION_OPEN',
      'FINALIZED',
    ]);
    expect(db.courses).toHaveLength(9);
    const current = db.applications.filter((item) => item.eventId === 6);
    expect(current).toHaveLength(48);
    expect(new Set(current.map((item) => item.status))).toEqual(
      new Set(['APPLIED', 'APPROVED', 'REJECTED', 'CANCELLED']),
    );
    const logs = db.logs.filter(
      (log) =>
        db.participations.find((item) => item.participationId === log.participationId)!.eventId ===
        6,
    );
    expect(logs.length).toBeGreaterThanOrEqual(60);
    // 상한 110 + 판본 연결된 도서 요청이 만든 검토 대기 일지 1건
    expect(logs.length).toBeLessThanOrEqual(111);
    expect(new Set(logs.map((log) => log.status))).toEqual(
      new Set(['SUBMITTED', 'APPROVED', 'REJECTED']),
    );
    expect(logs.some((log) => log.books.length > 1)).toBe(true);
    expect(db.notices.length).toBeGreaterThanOrEqual(10);
    expect(
      db.notices.some((notice) => notice.content.startsWith('<!-- pagepace:markdown -->')),
    ).toBe(true);
    expect(db.notices.some((notice) => !notice.content.startsWith('<!--'))).toBe(true);
    expect(new Set(db.importBatches[0].rows.map((row) => row.status))).toEqual(
      new Set([
        'MATCHED',
        'NEEDS_REVIEW',
        'ALREADY_APPLIED',
        'BOOK_VERIFIED',
        'NO_CREDIT',
        'UNMATCHED',
        'INVALID',
        'EXCLUDED',
      ]),
    );
  });

  it('완주자와 미완주자가 함께 있고, 이름·학번·이메일은 가상 값이다', () => {
    const db = createMockDb();
    const totals = db.participations
      .filter((item) => item.eventId === 6)
      .map((item) => participationTotals(db, item));
    expect(totals.some((item) => item.status === 'COMPLETED')).toBe(true);
    expect(totals.some((item) => item.status === 'APPROVED')).toBe(true);
    for (const user of db.users) {
      if (user.email) expect(user.email.endsWith('@example.com')).toBe(true);
      if (user.phone) expect(user.phone.startsWith('010-0000-')).toBe(true);
    }
  });
});

describe('목 API', () => {
  beforeEach(() => resetMockDb());

  it('로그인 없이는 관리자 API를 쓸 수 없고, 참가자 계정은 거절된다', async () => {
    expect((await call('/api/admin/events')).status).toBe(401);
    const userToken = await login(createMockDb().users[1].studentNo);
    expect((await call('/api/admin/events', { token: userToken })).status).toBe(403);
  });

  it('신청 삭제는 해당 회차의 한 명만 처리하고 삭제 후 회원 계정은 유지한다', async () => {
    const token = await login();
    const seed = createMockDb();
    const target = seed.applications.find(
      (item) => item.eventId === 7 && item.status === 'APPLIED',
    )!;
    const path = '/api/admin/applications/' + target.applicationId;
    const version = '&expectedUpdatedAt=' + encodeURIComponent(target.updatedAt);
    const remove = { method: 'DELETE', token };
    const before = (await call('/api/admin/applications?eventId=7', { token })).payload.data;
    const otherEvent = (await call('/api/admin/participations/roster?eventId=6', { token })).payload
      .data;
    expect((await call(path + '?eventId=6' + version, remove)).status).toBe(404);
    expect((await call(path + '?eventId=7' + version, { method: 'DELETE' })).status).toBe(401);
    const member = seed.users.find((item) => item.userId === target.userId)!;
    expect(
      (
        await call(path + '?eventId=7' + version, {
          method: 'DELETE',
          token: await login(member.studentNo),
        })
      ).status,
    ).toBe(403);
    expect((await call(path + '?eventId=7', remove)).status).toBe(400);
    expect(
      (await call(path + '?eventId=7&expectedUpdatedAt=2000-01-01T00:00:00', remove)).payload.code,
    ).toBe('APPLICATION_CHANGED');
    expect((await call(path + '?eventId=7' + version, remove)).status).toBe(200);
    expect((await call(path + '?eventId=7' + version, remove)).status).toBe(404);
    expect((await call('/api/admin/applications?eventId=7', { token })).payload.data).toEqual(
      before.filter((row: { applicationId: number }) => row.applicationId !== target.applicationId),
    );
    expect(
      (await call('/api/admin/participations/roster?eventId=6', { token })).payload.data,
    ).toEqual(otherEvent);
    expect(await login(member.studentNo)).toBeTruthy();
  });
  it('신청 승인 후 오래된 신청 삭제를 거절하며 등록 경로에서는 연결된 신청까지 삭제한다', async () => {
    const token = await login();
    const target = createMockDb().applications.find(
      (item) => item.eventId === 7 && item.status === 'APPLIED',
    )!;
    const path = '/api/admin/applications/' + target.applicationId;
    const version = '&expectedUpdatedAt=' + encodeURIComponent(target.updatedAt);
    expect((await call(path + '/approve', { method: 'PATCH', token })).status).toBe(200);
    expect(
      (await call(path + '?eventId=7' + version, { method: 'DELETE', token })).payload.code,
    ).toBe('APPLICATION_ALREADY_PROCESSED');
    const roster = (await call('/api/admin/participations/roster?eventId=7', { token })).payload
      .data;
    const participation = roster.find(
      (r: { applicationId: number }) => r.applicationId === target.applicationId,
    );
    expect(
      (
        await call('/api/admin/participations/' + participation.participationId + '?eventId=7', {
          method: 'DELETE',
          token,
        })
      ).status,
    ).toBe(200);
    expect((await call(path, { token })).status).toBe(404);
  });
  it('직접 등록을 지워도 같은 회원의 다른 회차 참가는 보존한다', async () => {
    const db = createMockDb();
    const token = await login();
    const member = db.participations.find(
      (p) =>
        p.eventId === 6 && !db.applications.some((a) => a.userId === p.userId && a.eventId === 7),
    )!;
    const course = db.courses.find((c) => c.eventId === 7)!;
    const target = (
      await call('/api/admin/participations', {
        token,
        method: 'POST',
        ...json({ eventId: 7, courseId: course.courseId, userId: member.userId }),
      })
    ).payload.data;
    const before = (await call('/api/admin/participations/roster?eventId=6', { token })).payload
      .data;
    expect(
      (
        await call('/api/admin/participations/' + target.participationId + '?eventId=7', {
          method: 'DELETE',
          token,
        })
      ).status,
    ).toBe(200);
    const after = (await call('/api/admin/participations/roster?eventId=7', { token })).payload
      .data;
    expect(
      after.some(
        (row: { participationId: number | null }) => row.participationId === target.participationId,
      ),
    ).toBe(false);
    expect(
      (await call('/api/admin/participations/roster?eventId=6', { token })).payload.data,
    ).toEqual(before);
  });

  it('활동 기록이나 확정된 행사가 있는 참가자는 삭제하지 않는다', async () => {
    const db = createMockDb();
    const token = await login();
    const remove = { method: 'DELETE', token };
    const active = db.participations.find(
      (p) => p.eventId === 6 && db.logs.some((log) => log.participationId === p.participationId),
    )!;
    const closed = db.participations.find(
      (p) => db.events.find((e) => e.eventId === p.eventId)?.status === 'FINALIZED',
    )!;
    expect(
      (await call('/api/admin/participations/' + active.participationId + '?eventId=6', remove))
        .payload.code,
    ).toBe('PARTICIPATION_HAS_RECORDS');
    expect(
      (
        await call(
          '/api/admin/participations/' + closed.participationId + '?eventId=' + closed.eventId,
          remove,
        )
      ).payload.code,
    ).toBe('EVENT_CLOSED');
  });

  it('참가자 관리·독서일지·랭킹의 같은 참가자 정보가 서로 일치한다', async () => {
    const token = await login();
    const roster = (await call('/api/admin/participations/roster?eventId=6', { token })).payload
      .data;
    const logs = (await call('/api/admin/reading-logs?eventId=6', { token })).payload.data;
    const rankings = (await call('/api/admin/rankings?eventId=6', { token })).payload.data;
    expect(roster).toHaveLength(48);
    for (const log of logs) {
      const row = roster.find(
        (item: { participationId: number }) => item.participationId === log.participationId,
      );
      expect(row).toBeTruthy();
      expect([row.name, row.studentNo, row.courseName]).toEqual([
        log.userName,
        log.studentNo,
        log.courseName,
      ]);
    }
    const ranked = rankings.map(
      (item: { participationId: number; name: string; distance: number }) => [
        item.name,
        item.distance,
      ],
    );
    for (const [name] of ranked) {
      expect(roster.some((item: { name: string }) => item.name === name)).toBe(true);
    }
    const distances = rankings.map((item: { distance: number }) => item.distance);
    expect([...distances].sort((left, right) => right - left)).toEqual(distances);
    const ties = rankings.filter(
      (item: { rank: number }, _: number, list: { rank: number }[]) =>
        list.filter((other) => other.rank === item.rank).length > 1,
    );
    expect(ties.length).toBeGreaterThanOrEqual(2);
  });

  it('첫 일지가 대기 중인 책은 서평부터 확인하고, 일지를 승인할 때에만 거리를 한 번 더한다', async () => {
    const token = await login();
    const db = createMockDb();
    const batch = db.importBatches[0];
    const base = `/api/admin/review-imports/${batch.id}`;
    const { rows }: { rows: ImportedReview[] } = (await call(base + '?eventId=6', { token }))
      .payload.data;
    const row = rows.find(
      (item) =>
        item.status === 'MATCHED' &&
        item.candidates.some((c) => c.approvedPages === 0 && (c.pendingLogCount ?? 0) > 0),
    )!;
    const book = row.candidates[0];
    const target = db.participantBooks.find((b) => b.participantBookId === book.participantBookId)!;
    const log = db.logs.find(
      (l) =>
        l.participationId === target.participationId &&
        l.status === 'SUBMITTED' &&
        l.books.some((b) => b.libraryBookId === book.libraryBookId),
    )!;
    const distance = async () =>
      (await call('/api/admin/participations?eventId=6', { token })).payload.data.find(
        (p: { participationId: number }) => p.participationId === target.participationId,
      ).totalDistanceMeter;
    const request = {
      participantBookId: book.participantBookId,
      expectedApprovedPages: 0,
      expectedUncreditedPages: 0,
      expectedPendingLogCount: book.pendingLogCount,
      expectedPendingReadPages: book.pendingReadPages,
      note: '',
    };
    const verify = (body: object) =>
      call(`${base}/rows/${row.id}/confirm?eventId=6`, { token, method: 'POST', ...json(body) });
    const submittedPath = `/api/admin/reading-logs/review-targets/${book.participantBookId}/submitted-logs`;
    let submitted = (await call(submittedPath, { token })).payload.data;
    expect(submitted).toHaveLength(book.pendingLogCount!);
    expect(submitted).toContainEqual(
      expect.objectContaining({
        readingLogId: log.readingLogId,
        status: 'SUBMITTED',
        readingDate: log.readingDate,
      }),
    );
    const before = await distance();
    expect((await verify({ ...request, expectedPendingLogCount: 0 })).status).toBe(409);
    expect((await verify(request)).payload.data).toMatchObject({
      creditedPages: 0,
      creditedDistanceMeter: 0,
    });
    expect(await distance()).toBe(before);
    const acknowledge = () =>
      call(`/api/admin/reading-logs/${log.readingLogId}/approve`, {
        token,
        method: 'PATCH',
        ...json({ expectedUpdatedAt: log.updatedAt }),
      });
    expect((await acknowledge()).status).toBe(200);
    submitted = (await call(submittedPath, { token })).payload.data;
    expect(submitted).toContainEqual(
      expect.objectContaining({ readingLogId: log.readingLogId, status: 'APPROVED' }),
    );
    const verifiedIds = new Set(
      db.participantBooks
        .filter(
          (b) =>
            b.participationId === target.participationId &&
            (b.participantBookId === target.participantBookId ||
              b.evidence.some((e) => !e.revokedAt)),
        )
        .map((b) => b.libraryBookId),
    );
    const newlyApproved = log.books.reduce(
      (sum, b) => sum + (verifiedIds.has(b.libraryBookId) ? b.submittedReadPages : 0),
      0,
    );
    expect(newlyApproved).toBeGreaterThan(0);
    expect(await distance()).toBe(before + newlyApproved * 5);
    expect((await acknowledge()).status).toBe(409);
    expect(await distance()).toBe(before + newlyApproved * 5);
  });

  it('독서일지 승인은 목 상태와 집계에 반영되고, 다시 처리하면 충돌을 알린다', async () => {
    const token = await login();
    const pending = (await call('/api/admin/reading-logs?eventId=6&status=SUBMITTED', { token }))
      .payload.data;
    const target = pending.find(
      (log: { books: { pageExceeded: boolean }[] }) => !log.books.some((book) => book.pageExceeded),
    );
    const before = (await call('/api/admin/participations?eventId=6', { token })).payload.data.find(
      (item: { participationId: number }) => item.participationId === target.participationId,
    );

    const approved = await call(`/api/admin/reading-logs/${target.readingLogId}/approve`, {
      method: 'PATCH',
      token,
      ...json({ expectedUpdatedAt: target.updatedAt }),
    });
    expect(approved.status).toBe(200);
    expect(approved.payload.data.status).toBe('APPROVED');

    const after = (await call('/api/admin/participations?eventId=6', { token })).payload.data.find(
      (item: { participationId: number }) => item.participationId === target.participationId,
    );
    expect(after.totalPages).toBe(before.totalPages + target.totalReadPages);

    const again = await call(`/api/admin/reading-logs/${target.readingLogId}/reject`, {
      method: 'PATCH',
      token,
      ...json({ reason: '중복', expectedUpdatedAt: target.updatedAt }),
    });
    expect(again.status).toBe(409);
  });

  it('지원하지 않는 기능은 성공처럼 보이지 않고 501로 알린다', async () => {
    const token = await login();
    const upload = await call('/api/admin/review-imports?eventId=6', {
      method: 'POST',
      token,
      body: new FormData(),
    });
    expect(upload.status).toBe(501);
    expect(upload.payload.success).toBe(false);
    const unknown = await call('/api/admin/not-implemented', { token });
    expect(unknown.status).toBe(501);
  });

  it('공개 공지에는 학술정보팀만 보이고, 비공개 첨부는 관리자만 조회한다', async () => {
    const token = await login();
    const init = { title: '첨부 확인', content: '본문', pinned: false, visible: false };
    const multipart = new FormData();
    multipart.append('notice', new Blob([JSON.stringify(init)], { type: 'application/json' }));
    multipart.append('files', new File(['%PDF-1.7'], '신청서.pdf', { type: 'application/pdf' }));
    const { payload } = await call('/api/admin/notices', {
      method: 'POST',
      token,
      body: multipart,
    });
    const notice = payload.data;
    expect(notice.attachments).toHaveLength(1);
    const attachment = notice.attachments[0];
    expect(attachment.fileName).toBe('신청서.pdf');
    const path = `/notices/${notice.noticeId}/attachments/${attachment.attachmentId}`;
    const headers = { Authorization: `Bearer ${token}` };
    expect((await handleMockRequest('/api' + path)).status).toBe(404);
    expect((await handleMockRequest('/api/admin' + path)).status).toBe(401);
    const privateFile = await handleMockRequest('/api/admin' + path, { headers });
    expect(await privateFile.text()).toBe('%PDF-1.7');
    expect(privateFile.headers.get('Content-Disposition')).toContain('attachment;');
    const editUrl = `/api/admin/notices/${notice.noticeId}`;
    await call(editUrl, { token, method: 'PATCH', ...json({ ...init, visible: true }) });
    const published = await call(`/api/notices/${notice.noticeId}`);
    expect(published.payload.data.authorName).toBe('학술정보팀');
    expect(
      (await call('/api/notices')).payload.data.every(
        (n: { authorName: string }) => n.authorName === '학술정보팀',
      ),
    ).toBe(true);
    const publicFile = await handleMockRequest('/api' + path);
    expect(publicFile.headers.get('Content-Type')).toBe('application/pdf');
    expect(await publicFile.text()).toBe('%PDF-1.7');
    multipart.delete('files');
    multipart.set('notice', JSON.stringify({ ...init, visible: true, keepAttachmentIds: [] }));
    const updated = await call(editUrl, { token, method: 'PATCH', body: multipart });
    expect(updated.payload.data.attachments).toEqual([]);
    expect((await handleMockRequest('/api' + path)).status).toBe(404);
  });

  it('관리자가 저장한 FAQ 순서를 공개 질문에만 적용하고 오래된 순서로 덮어쓰지 않는다', async () => {
    const token = await login();
    const adminPath = '/api/admin/inquiries?kind=FAQ';
    const publicPath = '/api/inquiries?kind=FAQ';
    const savePath = '/api/admin/inquiries/faqs/order';
    const { items } = (await call(adminPath, { token })).payload.data as {
      items: { id: number; publicEntry: boolean }[];
    };
    const previousIds = items.map((item) => item.id);
    const orderedIds = [...previousIds].reverse();
    const save = (previous: number[], next: number[]) =>
      call(savePath, {
        token,
        method: 'PUT',
        ...json({ previousIds: previous, orderedIds: next }),
      });
    expect((await save(previousIds, orderedIds)).status).toBe(200);
    const published = (await call(publicPath)).payload.data.items as { id: number }[];
    expect(published.map((item) => item.id)).toEqual(
      items
        .toReversed()
        .filter((item) => item.publicEntry)
        .map((item) => item.id),
    );
    expect((await save(previousIds, orderedIds)).status).toBe(409);
    expect(
      (
        await save(
          orderedIds,
          orderedIds.map(() => orderedIds[0]),
        )
      ).status,
    ).toBe(400);
  });

  it('종류가 다른 파일을 사진으로 올리면 공지가 저장되지 않는다', async () => {
    const token = await login();
    const boardBefore = (await call('/api/admin/notices', { token })).payload.data;
    const multipart = new FormData();
    multipart.set(
      'notice',
      JSON.stringify({ title: '잘못된 첨부', content: '본문', visible: true }),
    );
    multipart.set('files', new File(['일반 문서'], '사진.png', { type: 'image/png' }));
    const rejected = await call('/api/admin/notices', { token, method: 'POST', body: multipart });
    expect(rejected.status).toBe(400);
    expect(rejected.payload.code).toBe('INVALID_NOTICE_ATTACHMENT');
    expect((await call('/api/admin/notices', { token })).payload.data).toEqual(boardBefore);
  });

  it('공지 저장은 목 상태에만 남고 초기화하면 처음 상태로 돌아간다', async () => {
    const token = await login();
    const created = await call('/api/admin/notices', {
      method: 'POST',
      token,
      ...json({
        title: '목 공지',
        content: '본문',
        bodyColor: 'DEFAULT',
        pinned: false,
        visible: true,
      }),
    });
    expect(created.status).toBe(200);
    expect(
      (await call('/api/notices')).payload.data.some(
        (notice: { title: string }) => notice.title === '목 공지',
      ),
    ).toBe(true);
    resetMockDb();
    expect(
      (await call('/api/notices')).payload.data.some(
        (notice: { title: string }) => notice.title === '목 공지',
      ),
    ).toBe(false);
  });
});

describe('대량 검토 목데이터', () => {
  it.each(['large', 'large-pending', 'large-single', 'large-empty'] as const)(
    '%s: 40명이 30일 동안 낸 1,200건과 상태별 건수를 맞추고 ID가 겹치지 않는다',
    async (variant) => {
      const { addLargeReviewEvent, LARGE_EVENT_ID, LARGE_EXPECTED, LARGE_BOOK_REQUESTS } =
        await import('../src/mocks/mockLargeData');
      const db = createMockDb();
      const before = db.logs.length;
      addLargeReviewEvent(db, variant);
      const participationIds = new Set(
        db.participations.filter((p) => p.eventId === LARGE_EVENT_ID).map((p) => p.participationId),
      );
      expect(participationIds.size).toBe(40);
      const logs = db.logs.filter((log) => participationIds.has(log.participationId));
      expect(logs).toHaveLength(1200);
      expect(db.logs).toHaveLength(before + 1200);
      const counts = { SUBMITTED: 0, APPROVED: 0, REJECTED: 0 };
      for (const log of logs) counts[log.status] += 1;
      expect(counts).toEqual(LARGE_EXPECTED[variant]);
      // 도서 확인 요청: 확인 대기 건수는 variant별, 처리 기록은 이관 6·반려 4건이며 요청 번호가 겹치지 않는다
      const requests = db.bookRequests.filter((item) => item.eventId === LARGE_EVENT_ID);
      const requestCounts = { PENDING: 0, LINKED: 0, REJECTED: 0 };
      for (const item of requests) requestCounts[item.status] += 1;
      expect(requestCounts).toEqual({
        PENDING: LARGE_BOOK_REQUESTS[variant],
        LINKED: 6,
        REJECTED: 4,
      });
      expect(new Set(db.bookRequests.map((item) => item.id)).size).toBe(db.bookRequests.length);
      for (const item of requests) expect(participationIds.has(item.participationId)).toBe(true);
      // ID 정합성: 일지·참가·참가 도서·사용자 ID가 다른 행사와 겹치지 않는다
      for (const key of ['readingLogId'] as const)
        expect(new Set(db.logs.map((log) => log[key])).size).toBe(db.logs.length);
      expect(new Set(db.participantBooks.map((b) => b.participantBookId)).size).toBe(
        db.participantBooks.length,
      );
      expect(new Set(db.users.map((u) => u.userId)).size).toBe(db.users.length);
      for (const log of logs) {
        const p = db.participations.find((item) => item.participationId === log.participationId)!;
        expect(db.users.some((u) => u.userId === p.userId)).toBe(true);
        for (const line of log.books)
          expect(db.library.some((b) => b.libraryBookId === line.libraryBookId)).toBe(true);
      }
      // 승인 누적은 책 전체 쪽수를 넘지 않는다(쪽수 초과는 검토 대기 일지에만 둔다)
      const approved = new Map<string, number>();
      for (const log of logs.filter((item) => item.status === 'APPROVED'))
        for (const line of log.books) {
          const k = log.participationId + ':' + line.libraryBookId;
          approved.set(k, (approved.get(k) ?? 0) + line.submittedReadPages);
        }
      for (const [k, pages] of approved) {
        const book = db.library.find((b) => b.libraryBookId === Number(k.split(':')[1]))!;
        expect(pages).toBeLessThanOrEqual(book.pageCount);
      }
      expect(logs.some((log) => log.books.length > 1)).toBe(true);
    },
  );
});
