import type { ReadingLogStatus } from './readingLog';

/** 서버 ReadingLogStatus enum과 동일한 값입니다. */
export type AdminReadingLogStatus = ReadingLogStatus;

export type AdminReadingLogBookResponse = {
  readingLogBookId: number;
  libraryBookId?: number | null;
  participantBookId?: number | null;
  reviewVerified?: boolean;
  bookTitle: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  callNo?: string | null;
  coverImageUrl: string | null;
  totalBookPages: number;
  submittedReadPages: number;
  existingApprovedReadPages: number;
  expectedApprovedReadPages: number;
  remainingPagesAfterApproval: number;
  completedAfterApproval: boolean;
  pageExceeded: boolean;
  warningMessage: string | null;
  displayOrder: number;
  /** 세트 자료의 권(v.1 ...) */
  volume?: string | null;
  /** 도서관 전자책 */
  ebook?: boolean;
  /** 도서관 목록에 쪽수가 없어 전체 쪽수를 참가자가 입력했습니다. */
  readerPages?: boolean;
};

export type AdminReadingLogResponse = {
  readingLogId: number;
  participationId: number;
  userId: number;
  studentNo: string;
  userName: string;
  eventId: number;
  eventTitle: string;
  courseId: number;
  courseName: string;
  readingDate: string;
  totalReadPages: number;
  convertedDistanceMeter: number;
  status: AdminReadingLogStatus;
  memo?: string | null;
  adminComment: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  books: AdminReadingLogBookResponse[];
  recommendedRejectReasons: string[] | null;
};

export type AdminReadingLogListParams = {
  eventId: number;
  status?: AdminReadingLogStatus;
};

export type RejectAdminReadingLogRequest = {
  reason: string;
  expectedUpdatedAt: string;
};
