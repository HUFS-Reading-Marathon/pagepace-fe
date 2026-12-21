import { ApiError, apiRequest } from './apiClient';

export type NoticeMailKind =
  'INQUIRY_ANSWER' | 'REVIEW_REJECTION' | 'READING_LOG_REJECTION' | 'READING_LOG_ADJUSTMENT';
export type NoticeMailStatus = 'PENDING' | 'SENT' | 'FAILED' | 'CANCELED';

/** 대상(문의·미승인·반려 일지)별 가장 최근 안내 메일. 받는 주소는 가려서 옵니다. */
export type NoticeMailDelivery = {
  id: number;
  kind: NoticeMailKind;
  targetId: number;
  status: NoticeMailStatus;
  recipient: string;
  attempts: number;
  requestedAt: string;
  sentAt: string | null;
};

export async function sendNoticeMail(kind: NoticeMailKind, targetId: number) {
  const result = await apiRequest<NoticeMailDelivery>('/api/admin/notice-mails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, targetId }),
  });
  if (!result?.id) throw new ApiError('메일 발송 요청 결과를 확인하지 못했습니다.');
  return result;
}

export async function getNoticeMails(kind: NoticeMailKind, targetIds: number[]) {
  if (!targetIds.length) return [];
  const query = new URLSearchParams({ kind, targetIds: targetIds.join(',') });
  return (await apiRequest<NoticeMailDelivery[]>(`/api/admin/notice-mails?${query}`)) ?? [];
}
