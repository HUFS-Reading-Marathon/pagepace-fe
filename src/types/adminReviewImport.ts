import type { ImportedReview, ReviewCandidate } from '../api/reviewImportApi';
import { METERS_PER_PAGE } from '../constants/reading';
import { formatKoDateTime24 } from '../utils/date';

export type ReviewImportStatus = ImportedReview['status'];

/** 솔라스 엑셀 행 대조 상태를 사서가 쓰는 말로 표시합니다. */
export const REVIEW_IMPORT_STATUS_LABELS: Record<ReviewImportStatus, string> = {
  MATCHED: '반영 가능',
  NEEDS_REVIEW: '확인 필요',
  ALREADY_APPLIED: '반영 완료',
  BOOK_VERIFIED: '인정된 도서',
  NO_CREDIT: '반영 불가',
  UNMATCHED: '기록 없음',
  INVALID: '자료 오류',
  EXCLUDED: '비참가자',
};

/**
 * 대조 결과 화면의 보기 단위입니다.
 * - ready: 경고 없이 일치해 바로 반영할 수 있는 서평 (여러 건을 한 번에 반영 가능)
 * - review: 후보 도서 또는 작성자를 확인해야 하는 서평
 * - done: 이 서평 또는 같은 책의 다른 서평으로 이미 인정된 행
 * - blocked: 반영할 수 없는 행 (기록 없음·자료 오류·인정할 쪽수 없음)
 * - excluded: 행사 참가자가 아닌 회원의 서평
 */
export type ReviewImportView = 'ready' | 'review' | 'done' | 'blocked' | 'excluded';

export const REVIEW_IMPORT_VIEWS: {
  key: ReviewImportView;
  label: string;
  statuses: ReviewImportStatus[];
}[] = [
  { key: 'ready', label: '반영 가능', statuses: ['MATCHED'] },
  { key: 'review', label: '확인 필요', statuses: ['NEEDS_REVIEW'] },
  { key: 'done', label: '처리 완료', statuses: ['ALREADY_APPLIED', 'BOOK_VERIFIED'] },
  { key: 'blocked', label: '반영 불가', statuses: ['NO_CREDIT', 'UNMATCHED', 'INVALID'] },
  { key: 'excluded', label: '비참가자', statuses: ['EXCLUDED'] },
];

export function getReviewImportView(status: ReviewImportStatus): ReviewImportView {
  return REVIEW_IMPORT_VIEWS.find((view) => view.statuses.includes(status))?.key ?? 'blocked';
}

/** 서버가 반영을 허용하는 상태(MATCHED, NEEDS_REVIEW)인지 확인합니다. */
export function isConfirmableRow(row: ImportedReview) {
  return (row.status === 'MATCHED' || row.status === 'NEEDS_REVIEW') && row.candidates.length > 0;
}

/** 대기 중인 첫 일지는 거리 없이 서평만 미리 승인할 수 있습니다. */
export function canVerifyReview(
  approvedPages: number,
  uncreditedPages: number,
  pendingLogCount = 0,
) {
  return (
    Number.isInteger(uncreditedPages) &&
    uncreditedPages >= 0 &&
    uncreditedPages <= approvedPages &&
    (uncreditedPages > 0 || (approvedPages === 0 && pendingLogCount > 0))
  );
}

export function canConfirmCandidate(candidate: ReviewCandidate) {
  return (
    candidate.distanceToCreditMeter === candidate.uncreditedPages * METERS_PER_PAGE &&
    canVerifyReview(candidate.approvedPages, candidate.uncreditedPages, candidate.pendingLogCount)
  );
}

export function isBulkConfirmableRow(row: ImportedReview) {
  const candidate = getDefaultCandidate(row);
  return (
    row.status === 'MATCHED' &&
    row.warnings.length === 0 &&
    !!candidate &&
    canConfirmCandidate(candidate)
  );
}

export function sumReviewCredit(rows: ImportedReview[]) {
  const books = new Set<number>();
  return rows.reduce(
    (sum, row) => {
      const candidate = getDefaultCandidate(row);
      if (candidate && !books.has(candidate.participantBookId)) {
        books.add(candidate.participantBookId);
        sum.pages += candidate.uncreditedPages;
        sum.meters += candidate.distanceToCreditMeter;
        sum.pendingMeters += (candidate.pendingReadPages ?? 0) * METERS_PER_PAGE;
      }
      return sum;
    },
    { pages: 0, meters: 0, pendingMeters: 0 },
  );
}

export function getDefaultCandidate(row: ImportedReview): ReviewCandidate | undefined {
  return row.candidates.length === 1 ? row.candidates[0] : undefined;
}

export const REVIEW_AUTO_CREDIT_GUIDE =
  '서평 승인 후에는 이 참가자가 같은 책으로 제출한 일지도 승인될 때마다 거리에 자동 반영됩니다.';

/** 이름·도서명 비교용 정규화 (공백·대소문자 차이는 같은 값으로 봅니다) */
export function normalizeForCompare(value: string | null | undefined) {
  return (value ?? '').normalize('NFC').replace(/\s+/g, '').toLowerCase();
}

export function formatPages(pages: number) {
  return `${pages.toLocaleString('ko-KR')}쪽`;
}

export function formatMeters(meters: number) {
  return `${meters.toLocaleString('ko-KR')}m`;
}

export function formatSourceTime(value: string | null) {
  return value ? formatKoDateTime24(value) : '시각 정보 없음';
}

/** 검색어가 엑셀 행 번호·작성자·회원번호·도서명·후보 도서명 중 하나와 맞는지 확인합니다. */
export function matchesReviewImportKeyword(row: ImportedReview, keyword: string) {
  const normalized = keyword.trim().toLowerCase();

  if (!normalized) {
    return true;
  }

  return [
    String(row.sourceRow),
    row.memberName ?? '',
    row.memberNo ?? '',
    row.bookTitle ?? '',
    ...row.candidates.flatMap((candidate) => [candidate.bookTitle, candidate.name]),
  ].some((value) => value.toLowerCase().includes(normalized));
}
