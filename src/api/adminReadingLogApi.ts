import type {
  AdminReadingLogListParams,
  AdminReadingLogResponse,
  RejectAdminReadingLogRequest,
} from '../types/adminReadingLogApi';
import { ApiError, apiRequest } from './apiClient';
import type { ReviewRejection } from './reviewRejectionApi';

const ADMIN_READING_LOGS_PATH = '/api/admin/reading-logs';

/** 이전 버전의 응답에는 제출 일지 집계가 없습니다. */
export type ReviewLogCounts = {
  approvedLogCount?: number;
  pendingLogCount?: number;
  pendingReadPages?: number;
};

export type AdminReviewTarget = ReviewLogCounts & {
  participantBookId: number;
  participationId: number;
  userId: number;
  userName: string;
  studentNo: string;
  bookTitle: string;
  author: string | null;
  approvedReadPages: number;
  distanceToCreditMeter: number;
  reviewSearchUrl: string | null;
  reviewSubmittedAt: string | null;
  reviewVerified: boolean;
  reviewVerifiedAt: string | null;
  /** 미승인(사유 안내) 중이면 그 기록. 참가자가 고친 서평이 인정되면 사라집니다. */
  rejection?: ReviewRejection | null;
};

/**
 * 서평 확인 대상 재조회 결과로 다음 목록을 정합니다. 조회가 실패하면 마지막으로 받은 목록을 그대로 두어,
 * 일시적인 오류가 "확인할 서평 없음"으로 보이지 않게 합니다.
 */
export function settleReviewTargets(
  previous: AdminReviewTarget[],
  result: PromiseSettledResult<AdminReviewTarget[]>,
) {
  return result.status === 'fulfilled' ? result.value : previous;
}

/** 서버가 확인 처리 후 돌려준 대상 하나를 목록에 반영합니다. */
export function replaceReviewTarget(targets: AdminReviewTarget[], updated: AdminReviewTarget) {
  return targets.map((target) =>
    target.participantBookId === updated.participantBookId ? updated : target,
  );
}

export function compareReviewTime(
  left: AdminReviewTarget,
  right: AdminReviewTarget,
  direction: 1 | -1 = 1,
) {
  const leftTime = left.reviewSubmittedAt ?? left.reviewVerifiedAt;
  const rightTime = right.reviewSubmittedAt ?? right.reviewVerifiedAt;
  if (!leftTime && rightTime) return 1;
  if (leftTime && !rightTime) return -1;
  return (
    direction * (leftTime ?? '').localeCompare(rightTime ?? '') ||
    left.participantBookId - right.participantBookId
  );
}

function validateId(id: number, label: '행사' | '독서일지') {
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(
      `${label} ID가 올바르지 않습니다.`,
      0,
      `INVALID_${label === '행사' ? 'EVENT' : 'READING_LOG'}_ID`,
    );
  }
}

export async function getAdminReadingLogs({ eventId, status }: AdminReadingLogListParams) {
  validateId(eventId, '행사');

  const searchParams = new URLSearchParams({
    eventId: String(eventId),
  });

  if (status) {
    searchParams.set('status', status);
  }

  const logs = await apiRequest<AdminReadingLogResponse[]>(
    `${ADMIN_READING_LOGS_PATH}?${searchParams.toString()}`,
    { method: 'GET' },
  );

  return logs ?? [];
}

export async function getAdminReadingLogDetail(readingLogId: number) {
  validateId(readingLogId, '독서일지');

  const log = await apiRequest<AdminReadingLogResponse>(
    `${ADMIN_READING_LOGS_PATH}/${readingLogId}`,
    { method: 'GET' },
  );

  if (!log) {
    throw new ApiError(
      '독서일지 상세 응답을 확인할 수 없습니다.',
      200,
      'INVALID_ADMIN_READING_LOG_RESPONSE',
    );
  }

  return log;
}

export async function getAdminReviewTargets(eventId: number) {
  validateId(eventId, '행사');
  const targets = await apiRequest<AdminReviewTarget[]>(
    `${ADMIN_READING_LOGS_PATH}/review-targets?eventId=${eventId}`,
    { method: 'GET' },
  );
  return targets ?? [];
}

export type ManualEvidence = {
  sourceUpdatedAt: string;
  sourceContent: string;
  expectedApprovedPages: number;
  expectedUncreditedPages: number;
  expectedPendingLogCount?: number;
  expectedPendingReadPages?: number;
  note?: string;
  replacesEvidenceId?: number;
};
export async function verifyAdminReview(participantBookId: number, evidence: ManualEvidence) {
  validateId(participantBookId, '독서일지');
  const result = await apiRequest<AdminReviewTarget>(
    `${ADMIN_READING_LOGS_PATH}/review-targets/${participantBookId}/verify`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evidence),
    },
  );
  if (!result || result.participantBookId !== participantBookId) {
    throw new ApiError('서평 확인 결과를 조회할 수 없습니다. 목록을 새로 조회해 주세요.');
  }
  return result;
}

/** 서평 확인 대상 도서에 포함된 승인 독서일지 한 건 */
export type ApprovedBookLog = {
  readingLogId: number;
  eventId: number;
  readingDate: string;
  pages: number;
};

export async function getApprovedBookLogs(participantBookId: number) {
  validateId(participantBookId, '독서일지');
  const logs = await apiRequest<ApprovedBookLog[]>(
    `${ADMIN_READING_LOGS_PATH}/review-targets/${participantBookId}/approved-logs`,
    { method: 'GET' },
  );
  return logs ?? [];
}

export type SubmittedBookLog = ApprovedBookLog & { status: 'APPROVED' | 'SUBMITTED' };

export async function getSubmittedBookLogs(participantBookId: number) {
  validateId(participantBookId, '독서일지');
  const rows = await apiRequest<SubmittedBookLog[]>(
    `${ADMIN_READING_LOGS_PATH}/review-targets/${participantBookId}/submitted-logs`,
    { method: 'GET' },
  );
  return rows ?? [];
}

/** 참가 도서별 서평 인정 이력 (솔라스 대조 또는 수동 확인) */
export type ReviewEvidence = {
  id: number;
  sourceUpdatedAt: string | null;
  creditedPages: number;
  sourceType: string;
  verifiedBy: string;
  verifiedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
  sourceContent: string | null;
  note: string | null;
  revokedBy: string | null;
};

export async function getReviewEvidence(participantBookId: number) {
  validateId(participantBookId, '독서일지');
  const evidence = await apiRequest<ReviewEvidence[]>(
    `${ADMIN_READING_LOGS_PATH}/review-targets/${participantBookId}/evidence`,
    { method: 'GET' },
  );
  return evidence ?? [];
}

export function revokeReviewEvidence(
  participantBookId: number,
  evidenceId: number,
  reason: string,
) {
  validateId(participantBookId, '독서일지');
  validateId(evidenceId, '독서일지');
  return apiRequest(
    `${ADMIN_READING_LOGS_PATH}/review-targets/${participantBookId}/evidence/${evidenceId}/revoke`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    },
  );
}

/** 책마다 인정 쪽수를 정해 승인합니다. 0쪽은 그 책만 반려하는 것이며, 바꾼 책에는 사유가 필요합니다. */
export type ReadingLogBookDecision = {
  readingLogBookId: number;
  approvedPages: number;
  note?: string;
};

export async function approveAdminReadingLog(
  readingLogId: number,
  expectedUpdatedAt: string,
  books?: ReadingLogBookDecision[],
  message?: string,
) {
  validateId(readingLogId, '독서일지');

  return apiRequest<AdminReadingLogResponse>(`${ADMIN_READING_LOGS_PATH}/${readingLogId}/approve`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      books?.length ? { expectedUpdatedAt, books, message } : { expectedUpdatedAt },
    ),
  });
}

export async function rejectAdminReadingLog(
  readingLogId: number,
  request: RejectAdminReadingLogRequest,
) {
  validateId(readingLogId, '독서일지');

  const reason = request.reason.trim();

  if (!reason) {
    throw new ApiError('반려 사유를 입력해 주세요.', 0, 'INVALID_REJECTION_REASON');
  }

  return apiRequest<AdminReadingLogResponse>(`${ADMIN_READING_LOGS_PATH}/${readingLogId}/reject`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ reason, expectedUpdatedAt: request.expectedUpdatedAt }),
  });
}

/** 처리 전에 쪽수 조정 안내 메일을 그려 봅니다(저장하지 않음). */
export async function previewAdjustmentMail(
  readingLogId: number,
  books: ReadingLogBookDecision[],
  message: string,
) {
  validateId(readingLogId, '독서일지');
  return apiRequest<{ subject: string; recipient: string; html: string }>(
    `${ADMIN_READING_LOGS_PATH}/${readingLogId}/adjustment-mail-preview`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ books, message }),
    },
  );
}
