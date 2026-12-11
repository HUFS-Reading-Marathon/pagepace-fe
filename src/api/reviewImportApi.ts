import { apiRequest, ApiError } from './apiClient';
import type { ReviewLogCounts } from './adminReadingLogApi';
import type { ReviewRejection } from './reviewRejectionApi';
export type ReviewImportBatch = {
  id: number;
  eventId: number;
  eventTitle: string;
  filename: string;
  rowCount: number;
  createdAt: string;
  uploadedBy: string;
};
export type ReviewCandidate = ReviewLogCounts & {
  participantBookId: number;
  name: string;
  studentNo: string;
  bookTitle: string;
  libraryBookId: number;
  approvedPages: number;
  uncreditedPages: number;
  distanceToCreditMeter: number;
  matchType: 'LIBRARY_ID' | 'TITLE' | 'MANUAL_SELECTION';
  author?: string | null;
  publisher?: string | null;
  isbn?: string | null;
};
export type ReviewVerification = {
  id: number;
  participantBookId: number;
  creditedPages: number;
  creditedDistanceMeter: number;
  verifiedBy: string;
  verifiedAt: string;
  alreadyApplied: boolean;
};
export type ImportedReview = {
  id: number;
  sourceRow: number;
  libraryBookId: number | null;
  bookTitle: string | null;
  bibliographicInfo: string | null;
  memberNo: string | null;
  memberName: string | null;
  reviewTitle: string | null;
  content: string | null;
  sourceUpdatedAt: string | null;
  status:
    | 'EXCLUDED'
    | 'INVALID'
    | 'UNMATCHED'
    | 'BOOK_VERIFIED'
    | 'NO_CREDIT'
    | 'MATCHED'
    | 'NEEDS_REVIEW'
    | 'ALREADY_APPLIED'
    | 'REJECTED';
  warnings: string[];
  candidates: ReviewCandidate[];
  verification: ReviewVerification | null;
  /** 미승인(사유 안내)한 원문이면 그 기록. 이전 서버 응답에는 없습니다. */
  rejection?: ReviewRejection | null;
  /** 반영 후보가 없을 때(예: 첫 독서일지보다 먼저 저장된 서평) 보완 안내를 묶을 참가 도서 */
  noticeBookId?: number | null;
};
export type ReviewImportDetail = {
  batch: ReviewImportBatch;
  page: number;
  totalPages: number;
  rows: ImportedReview[];
};
export type ReviewImportHistory = {
  page: number;
  totalPages: number;
  batches: ReviewImportBatch[];
};
export type ReviewConfirmation = {
  participantBookId: number;
  expectedApprovedPages: number;
  expectedUncreditedPages: number;
  expectedPendingLogCount?: number;
  expectedPendingReadPages?: number;
  note: string;
};
const PATH = '/api/admin/review-imports';
async function required<T>(path: string, options?: RequestInit): Promise<T> {
  const data = await apiRequest<T>(path, options);
  if (!data) throw new ApiError('서평 자료 응답을 확인할 수 없습니다.');
  return data;
}
export function uploadReviewExcel(eventId: number, file: File) {
  const body = new FormData();
  body.append('file', file);
  return required<ReviewImportBatch>(`${PATH}?eventId=${eventId}`, { method: 'POST', body });
}
export function getReviewImportHistory(eventId: number, page = 0) {
  return required<ReviewImportHistory>(`${PATH}?eventId=${eventId}&page=${page}`);
}
export function getReviewImportDetail(eventId: number, batchId: number, page = 0) {
  return required<ReviewImportDetail>(`${PATH}/${batchId}?eventId=${eventId}&page=${page}`);
}
export function confirmImportedReview(
  eventId: number,
  batchId: number,
  rowId: number,
  request: ReviewConfirmation,
) {
  return required<ReviewVerification>(
    `${PATH}/${batchId}/rows/${rowId}/confirm?eventId=${eventId}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    },
  );
}
