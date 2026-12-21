import { ApiError, apiRequest } from './apiClient';
import type { AdminApplicationDetail, AdminApplicationListItem } from '../types/adminApplication';

const ADMIN_APPLICATIONS_PATH = '/api/admin/applications';

function validateEventId(eventId: number) {
  if (!Number.isInteger(eventId) || eventId <= 0) {
    throw new ApiError('행사 ID가 올바르지 않습니다.', 0, 'INVALID_EVENT_ID');
  }
}

function validateApplicationId(applicationId: number) {
  if (!Number.isInteger(applicationId) || applicationId <= 0) {
    throw new ApiError('참가신청 ID가 올바르지 않습니다.', 0, 'INVALID_APPLICATION_ID');
  }
}

export async function getAdminApplications(eventId: number) {
  validateEventId(eventId);
  const searchParams = new URLSearchParams({
    eventId: String(eventId),
  });
  const applications = await apiRequest<AdminApplicationListItem[]>(
    `${ADMIN_APPLICATIONS_PATH}?${searchParams.toString()}`,
    { method: 'GET' },
  );

  return applications ?? [];
}

export async function getAdminApplicationDetail(applicationId: number) {
  validateApplicationId(applicationId);

  const application = await apiRequest<AdminApplicationDetail>(
    `${ADMIN_APPLICATIONS_PATH}/${applicationId}`,
    { method: 'GET' },
  );

  if (!application) {
    throw new ApiError(
      '참가신청 상세 응답을 확인할 수 없습니다.',
      200,
      'INVALID_APPLICATION_DETAIL_RESPONSE',
    );
  }

  return application;
}

export async function approveAdminApplication(applicationId: number) {
  validateApplicationId(applicationId);

  return apiRequest<AdminApplicationDetail>(`${ADMIN_APPLICATIONS_PATH}/${applicationId}/approve`, {
    method: 'PATCH',
  });
}

/** 승인·반려하기 전에 신청자가 받을 결과 메일을 미리 봅니다. 저장하지 않습니다. */
export async function previewAdminApplicationMail(
  applicationId: number,
  approve: boolean,
  reason?: string,
) {
  validateApplicationId(applicationId);
  return apiRequest<{ subject: string; recipient: string; html: string }>(
    `${ADMIN_APPLICATIONS_PATH}/${applicationId}/mail-preview`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approve, reason: reason?.trim() || null }),
    },
  );
}

export async function rejectAdminApplication(applicationId: number, reason: string) {
  validateApplicationId(applicationId);
  const normalizedReason = reason.trim();

  if (!normalizedReason) {
    throw new ApiError('반려 사유를 입력해 주세요.', 0, 'INVALID_REASON');
  }

  return apiRequest<AdminApplicationDetail>(`${ADMIN_APPLICATIONS_PATH}/${applicationId}/reject`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: normalizedReason }),
  });
}
