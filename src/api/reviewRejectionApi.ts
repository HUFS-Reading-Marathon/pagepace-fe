import { ApiError, apiRequest } from './apiClient';
import { eventQuery } from '../utils/eventSelection';

/** 관리자가 인정하지 않은 서평(미승인) 기록. 사유는 참가자에게 그대로 안내됩니다. */
export type ReviewRejection = {
  id: number;
  participantBookId: number | null;
  reason: string;
  rejectedBy: string;
  rejectedAt: string;
};

/** 참가자에게 보이는 서평 안내 */
export type ReviewNotice = {
  id: number;
  participantBookId: number | null;
  bookTitle: string | null;
  reviewTitle: string | null;
  reviewUpdatedAt: string | null;
  reason: string;
  notifiedAt: string;
};

async function send(path: string, method: string, body?: object) {
  const data = await apiRequest<ReviewRejection>(path, {
    method,
    ...(body
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
  if (!data) throw new ApiError('미승인 처리 결과를 확인할 수 없습니다.');
  return data;
}

/** 엑셀 대조 행을 미승인합니다. 참가 도서를 특정할 수 있으면 함께 보냅니다. */
export function rejectImportedReview(
  eventId: number,
  batchId: number,
  rowId: number,
  reason: string,
  participantBookId?: number | null,
) {
  return send(
    `/api/admin/review-imports/${batchId}/rows/${rowId}/reject?eventId=${eventId}`,
    'POST',
    {
      reason,
      participantBookId: participantBookId || null,
    },
  );
}

/** 개별 확인 대상(엑셀에 없는 서평)을 미승인합니다. */
export function rejectReviewTarget(participantBookId: number, reason: string) {
  return send(`/api/admin/reading-logs/review-targets/${participantBookId}/reject`, 'POST', {
    reason,
  });
}

export function cancelReviewRejection(id: number) {
  return send(`/api/admin/review-rejections/${id}/cancel`, 'PATCH');
}

export async function getMyReviewNotices(eventId?: number | null) {
  return (
    (await apiRequest<ReviewNotice[]>(
      `/api/me/review-notices${eventQuery(eventId ?? undefined)}`,
    )) ?? []
  );
}
