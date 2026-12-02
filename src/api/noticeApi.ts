import { ApiError, apiRequest, requestBlob } from './apiClient';

export const NOTICE_PUBLIC_AUTHOR = '학술정보팀';

export type NoticeAttachment = {
  attachmentId: number;
  inlineKey?: string | null;
  fileName: string;
  contentType: string;
  size: number;
};

export type NoticeColor = 'DEFAULT' | 'NAVY' | 'RED';

export type Notice = {
  noticeId: number;
  title: string;
  content: string;
  bodyColor?: NoticeColor | null;
  pinned: boolean;
  visible: boolean;
  authorName: string;
  attachments?: NoticeAttachment[];
  publishedAt: string | null;
  updatedAt: string;
};

export type NoticeRequest = Pick<Notice, 'title' | 'content' | 'bodyColor' | 'pinned' | 'visible'>;

const NOTICES_PATH = '/api/notices';
const ADMIN_NOTICES_PATH = '/api/admin/notices';

type AttachmentChanges = {
  keepAttachmentIds: number[];
  files: File[];
  fileInlineKeys?: (string | null)[];
};

function saveOptions(
  method: 'POST' | 'PATCH',
  body: NoticeRequest,
  changes?: AttachmentChanges,
): RequestInit {
  if (changes) {
    const form = new FormData();
    form.append(
      'notice',
      new Blob(
        [
          JSON.stringify({
            ...body,
            keepAttachmentIds: changes.keepAttachmentIds,
            fileInlineKeys: changes.fileInlineKeys,
          }),
        ],
        { type: 'application/json' },
      ),
    );
    changes.files.forEach((file) => form.append('files', file));
    return { method, body: form };
  }
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

export async function getNotices() {
  const notices = await apiRequest<Notice[]>(NOTICES_PATH, {
    method: 'GET',
    skipAuth: true,
  });

  return notices ?? [];
}

export async function getNotice(noticeId: string | number) {
  const notice = await apiRequest<Notice>(`${NOTICES_PATH}/${noticeId}`, {
    method: 'GET',
    skipAuth: true,
  });

  if (!notice) {
    throw new ApiError('공지사항 응답을 확인할 수 없습니다.', 200, 'INVALID_NOTICE_RESPONSE');
  }

  return notice;
}

export async function getAdminNotices() {
  const notices = await apiRequest<Notice[]>(ADMIN_NOTICES_PATH, {
    method: 'GET',
  });

  return notices ?? [];
}

export function createAdminNotice(request: NoticeRequest, changes?: AttachmentChanges) {
  return apiRequest<Notice>(ADMIN_NOTICES_PATH, saveOptions('POST', request, changes));
}

export function updateAdminNotice(
  noticeId: number,
  request: NoticeRequest,
  changes?: AttachmentChanges,
) {
  return apiRequest<Notice>(
    `${ADMIN_NOTICES_PATH}/${noticeId}`,
    saveOptions('PATCH', request, changes),
  );
}

export function deleteAdminNotice(noticeId: number) {
  return apiRequest<null>(`${ADMIN_NOTICES_PATH}/${noticeId}`, {
    method: 'DELETE',
  });
}

export function getNoticeAttachment(
  noticeId: number,
  attachmentId: number,
  admin: boolean,
  signal?: AbortSignal,
) {
  const base = admin ? ADMIN_NOTICES_PATH : NOTICES_PATH;
  return requestBlob(`${base}/${noticeId}/attachments/${attachmentId}`, {
    skipAuth: !admin,
    signal,
  });
}
