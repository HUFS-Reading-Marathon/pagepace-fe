import { ApiError, apiRequest, downloadExcel } from './apiClient';
import type {
  AdminApplicationAffiliationType,
  AdminApplicationStatus,
} from '../types/adminApplication';
import type { ParticipationStatus } from '../types/participation';

export type RosterRow = {
  serialNo: number;
  applicationId: number | null;
  applicationUpdatedAt: string | null;
  participationId: number | null;
  eventId: number;
  courseId: number;
  courseName: string;
  studentNo: string;
  name: string;
  email: string;
  phone: string | null;
  affiliationType: AdminApplicationAffiliationType;
  department: string | null;
  college: string | null;
  grade: string | null;
  gender: string | null;
  applicationStatus: AdminApplicationStatus | null;
  participationStatus: ParticipationStatus | null;
  registeredAt: string;
  rejectReason: string | null;
  /** 제출한 독서일지 수(검토 대기·승인·반려 포함). 참가 등록 전이면 null */
  readingLogCount?: number | null;
};

export const ROSTER_STATUSES = {
  APPLIED: '승인 대기',
  APPROVED: '승인',
  COMPLETED: '완주',
  REJECTED: '반려',
  CANCELLED: '참가 취소',
  DISQUALIFIED: '실격',
};

export function rosterKey(row: RosterRow) {
  return row.participationId ? -row.participationId : row.applicationId!;
}

export function rosterStatus(row: RosterRow) {
  return row.participationStatus ?? row.applicationStatus;
}

export async function getRoster(eventId: number) {
  return (
    (await apiRequest<RosterRow[]>(`/api/admin/participations/roster?eventId=${eventId}`)) ?? []
  );
}

export function deleteRosterRegistration(
  eventId: number,
  row: Pick<RosterRow, 'eventId' | 'participationId' | 'applicationId' | 'applicationUpdatedAt'>,
) {
  const resource = row.participationId == null ? 'applications' : 'participations';
  const id = row.participationId ?? row.applicationId;
  if (
    eventId !== row.eventId ||
    !Number.isSafeInteger(eventId) ||
    eventId < 1 ||
    id == null ||
    !Number.isSafeInteger(id) ||
    id < 1
  ) {
    throw new ApiError('삭제할 신청 정보를 확인해 주세요.');
  }
  const params = new URLSearchParams({ eventId: String(eventId) });
  if (resource === 'applications') {
    if (!row.applicationUpdatedAt)
      throw new ApiError('신청 변경 정보를 불러올 수 없습니다.', 409, 'APPLICATION_CHANGED');
    params.set('expectedUpdatedAt', row.applicationUpdatedAt);
  }
  return apiRequest<null>(`/api/admin/${resource}/${id}?${params}`, { method: 'DELETE' });
}

export function downloadRoster(eventId: number, rows: (RosterRow & { number: number })[]) {
  return downloadExcel(`/api/admin/reports/${eventId}/roster`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(rows.map((row) => ({ key: rosterKey(row), number: row.number }))),
  });
}
