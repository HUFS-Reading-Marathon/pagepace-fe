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

/** 처리하기 전에 입력 중인 내용으로 그려 볼 때의 초안. 서평 안내는 엑셀 행 또는 참가 도서로 대상을 찾습니다. */
export type NoticeMailDraft = {
  message: string;
  guidance?: boolean;
  reviewRowId?: number | null;
  participantBookId?: number | null;
};

export type NoticeMailPreviewResult = { subject: string; recipient: string; html: string };

/** 참가자가 받을 메일을 미리 봅니다. draft가 없으면 지금 보낼 내용 그대로 그립니다. 저장·발송하지 않습니다. */
export async function previewNoticeMail(
  kind: NoticeMailKind,
  targetId: number | null,
  draft?: NoticeMailDraft,
) {
  return apiRequest<NoticeMailPreviewResult>('/api/admin/notice-mails/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, targetId, draft: draft ?? null }),
  });
}

export async function getNoticeMails(kind: NoticeMailKind, targetIds: number[]) {
  if (!targetIds.length) return [];
  const query = new URLSearchParams({ kind, targetIds: targetIds.join(',') });
  return (await apiRequest<NoticeMailDelivery[]>(`/api/admin/notice-mails?${query}`)) ?? [];
}
