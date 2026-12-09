import { apiRequest, ApiError } from './apiClient';
import type { ParticipationStatus } from '../types/participation';

export type ActivityLogStatus = 'SUBMITTED' | 'APPROVED' | 'REJECTED';
export type ActivityReviewState = 'NONE' | 'NOT_SUBMITTED' | 'SUBMITTED' | 'VERIFIED';

export type ParticipantActivity = {
  participant: {
    participationId: number;
    userId: number;
    eventId: number;
    eventTitle: string;
    courseName: string;
    name: string;
    studentNo: string;
    department: string | null;
    status: ParticipationStatus;
    approvedPages: number;
    verifiedDistanceMeter: number;
  };
  summary: {
    logCount: number;
    approvedLogCount: number;
    submittedLogCount: number;
    rejectedLogCount: number;
    approvedPages: number;
    pendingPages: number;
    bookCount: number;
    reviewTargetCount: number;
    reviewSubmittedCount: number;
    reviewVerifiedCount: number;
  };
  books: ActivityBook[];
  logs: ActivityLog[];
};

export type ActivityBook = {
  participantBookId: number;
  bookTitle: string;
  author: string | null;
  publisher: string | null;
  callNo: string | null;
  totalBookPages: number;
  approvedReadPages: number;
  pendingReadPages: number;
  completed: boolean;
  logCount: number;
  reviewState: ActivityReviewState;
  reviewSubmittedAt: string | null;
  reviewVerifiedAt: string | null;
  reviewVerifiedBy: string | null;
};

export type ActivityLog = {
  readingLogId: number;
  readingDate: string;
  submittedAt: string;
  status: ActivityLogStatus;
  totalReadPages: number;
  reviewedAt: string | null;
  reviewedBy: string | null;
  adminComment: string | null;
  viaBookRequest: boolean;
  books: {
    participantBookId: number | null;
    bookTitle: string;
    readPages: number;
    totalBookPages: number;
  }[];
};

export async function getParticipantActivity(participationId: number) {
  const activity = await apiRequest<ParticipantActivity>(
    `/api/admin/participations/${participationId}/activity`,
  );
  if (!activity) throw new ApiError('참가자 활동 응답이 없습니다.');
  return activity;
}
