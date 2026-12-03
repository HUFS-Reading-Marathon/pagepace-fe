import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from '../src/api/apiClient';
import { deleteRosterRegistration } from '../src/api/adminRosterApi';
import { getEventSummary } from '../src/api/eventApi';
import { getCurrentParticipation, getReadingLogParticipation } from '../src/api/participationApi';
import { getMyBookProgress, getReviewTargetBooks } from '../src/api/readingLogApi';
import { getRankings, getAdminRankings } from '../src/api/rankingApi';
import { selectEvent } from '../src/utils/eventSelection';
import type { MyParticipation } from '../src/types/participation';

vi.mock('../src/api/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/apiClient')>()),
  apiRequest: vi.fn(),
}));
beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  vi.stubGlobal('window', new EventTarget());
  vi.mocked(apiRequest).mockReset().mockResolvedValue([]);
});
describe('develop 병합 후 행사 및 권한별 API 연동', () => {
  it('개인 행사 선택을 참가 조회와 서평 안내에 함께 전달한다', async () => {
    selectEvent('personal', 7);
    await getCurrentParticipation();
    await getReviewTargetBooks();
    await getMyBookProgress();
    expect(vi.mocked(apiRequest).mock.calls.map((call) => call[0])).toEqual([
      '/api/me/participations/current?eventId=7',
      '/api/me/review-target-books?eventId=7',
      '/api/me/book-progress?eventId=7',
    ]);
  });
  it('다른 행사 일지를 수정할 때 명시한 행사가 저장된 선택보다 우선한다', async () => {
    selectEvent('personal', 7);
    await getReviewTargetBooks(2);
    await getMyBookProgress(2);
    expect(vi.mocked(apiRequest).mock.calls.map((call) => call[0])).toEqual([
      '/api/me/review-target-books?eventId=2',
      '/api/me/book-progress?eventId=2',
    ]);
  });
  it('공개 집계는 기록 없는 참가자를 포함하는 서버 값을 그대로 받는다', async () => {
    const summary = {
      eventId: 7,
      courseId: 2,
      participantCount: 12,
      completedCount: 1,
      approvedPages: 100,
      verifiedDistanceMeter: 300,
      maxDistanceMeter: 300,
    };
    vi.mocked(apiRequest).mockResolvedValue(summary);
    expect(await getEventSummary(7, 2)).toEqual(summary);
    expect(apiRequest).toHaveBeenCalledWith('/api/events/7/summary?courseId=2', {
      method: 'GET',
      skipAuth: true,
    });
  });
  it('관리자 집계는 인증 요청을 유지한다', async () => {
    await getEventSummary(7, undefined, true);
    expect(apiRequest).toHaveBeenCalledWith('/api/admin/events/7/summary', {
      method: 'GET',
      skipAuth: false,
    });
  });
  it('공개 순위와 관리자 순위의 인증 경로를 구분한다', async () => {
    await getRankings(7, 2);
    await getAdminRankings(7, 2);
    const calls = vi.mocked(apiRequest).mock.calls;
    expect(calls[0][0]).toContain('/api/rankings?eventId=7');
    expect(calls[0][1]).toMatchObject({ skipAuth: true });
    expect(calls[1][0]).toContain('/api/admin/rankings?eventId=7');
    expect(calls[1][1]).not.toHaveProperty('skipAuth', true);
  });
});

describe('독서일지 및 서재 기본 참가 회차', () => {
  const open = {
    eventId: 1,
    participationStatus: 'APPROVED',
    eventStatus: 'IN_PROGRESS',
    eventStartDate: '2000-01-01',
    eventEndDate: '2099-12-31',
  } as MyParticipation;
  const closed = { ...open, eventId: 2, eventStatus: 'FINALIZED' };
  const notFound = new ApiError('참가 정보 없음', 404, 'PARTICIPATION_NOT_FOUND');

  it('공개 행사에 참가 중이면 그 정보를 그대로 사용한다', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce(open);
    await expect(getReadingLogParticipation()).resolves.toBe(open);
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });

  it('공개 행사 미참가 시 본인이 일지를 작성할 수 있는 유일한 회차를 사용한다', async () => {
    vi.mocked(apiRequest).mockRejectedValueOnce(notFound).mockResolvedValueOnce([closed, open]);
    await expect(getReadingLogParticipation()).resolves.toBe(open);
  });

  it.each([[closed], [open, { ...open, eventId: 3 }]])(
    '접수 중인 본인 회차가 없거나 여러 개면 원래 오류를 유지한다 (%#)',
    async (...candidates) => {
      vi.mocked(apiRequest).mockRejectedValueOnce(notFound).mockResolvedValueOnce(candidates);
      await expect(getReadingLogParticipation()).rejects.toBe(notFound);
    },
  );

  it('참가자가 선택한 회차는 다른 회차로 바꾸지 않는다', async () => {
    selectEvent('personal', 7);
    vi.mocked(apiRequest).mockRejectedValueOnce(notFound);
    await expect(getReadingLogParticipation()).rejects.toBe(notFound);
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiRequest).mock.calls[0][0]).toBe('/api/me/participations/current?eventId=7');
  });

  it('인증 오류나 서버 오류에는 대체 조회를 하지 않는다', async () => {
    const error = new ApiError('조회 실패', 500, 'INTERNAL_ERROR');
    vi.mocked(apiRequest).mockRejectedValueOnce(error);
    await expect(getReadingLogParticipation()).rejects.toBe(error);
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });
});

describe('참가자 명단에서 선택한 신청 삭제', () => {
  it('승인·직접등록은 참가 번호로, 대기 신청은 신청 번호로 행사 안에서만 삭제한다', async () => {
    vi.mocked(apiRequest).mockResolvedValue(null);
    const timestamp = '2026-12-03T11:42:13.123456';
    await deleteRosterRegistration(2, {
      eventId: 2,
      participationId: 17,
      applicationId: 32,
      applicationUpdatedAt: timestamp,
    });
    await deleteRosterRegistration(2, {
      eventId: 2,
      participationId: 5,
      applicationId: null,
      applicationUpdatedAt: null,
    });
    await deleteRosterRegistration(2, {
      eventId: 2,
      participationId: null,
      applicationId: 17,
      applicationUpdatedAt: timestamp,
    });
    expect(vi.mocked(apiRequest).mock.calls).toEqual([
      ['/api/admin/participations/17?eventId=2', { method: 'DELETE' }],
      ['/api/admin/participations/5?eventId=2', { method: 'DELETE' }],
      [
        '/api/admin/applications/17?eventId=2&expectedUpdatedAt=2026-12-03T11%3A42%3A13.123456',
        { method: 'DELETE' },
      ],
    ]);
  });

  it('현재 행사와 다르거나 삭제 대상 번호가 없으면 요청하지 않는다', () => {
    expect(() =>
      deleteRosterRegistration(1, {
        eventId: 2,
        participationId: 3,
        applicationId: 4,
        applicationUpdatedAt: null,
      }),
    ).toThrow();
    expect(() =>
      deleteRosterRegistration(1, {
        eventId: 1,
        participationId: null,
        applicationId: null,
        applicationUpdatedAt: null,
      }),
    ).toThrow();
    expect(() =>
      deleteRosterRegistration(1, {
        eventId: 1,
        participationId: null,
        applicationId: 17,
        applicationUpdatedAt: null,
      }),
    ).toThrow();
    expect(apiRequest).not.toHaveBeenCalled();
  });
});
