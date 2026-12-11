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
  REJECTED: '미승인',
};

/**
 * 대조 결과 화면의 보기 단위입니다.
 * - ready: 경고 없이 일치해 바로 반영할 수 있는 서평 (여러 건을 한 번에 반영 가능)
 * - review: 후보 도서 또는 작성자를 확인해야 하는 서평
 * - done: 이 서평 또는 같은 책의 다른 서평으로 이미 인정된 행
 * - blocked: 반영할 수 없는 행 (기록 없음·자료 오류·인정할 쪽수 없음)
 * - rejected: 인정하지 않고 사유를 참가자에게 안내한 서평 (참가자가 고쳐 다시 올라오면 새 행으로 대조)
 * 행사 참가자가 아닌 회원의 서평(EXCLUDED)은 거리와 관계없어 어느 보기에도 넣지 않습니다.
 */
export type ReviewImportView = 'ready' | 'review' | 'done' | 'blocked' | 'rejected';

export const REVIEW_IMPORT_VIEWS: {
  key: ReviewImportView;
  label: string;
  statuses: ReviewImportStatus[];
}[] = [
  { key: 'ready', label: '반영 가능', statuses: ['MATCHED'] },
  { key: 'review', label: '확인 필요', statuses: ['NEEDS_REVIEW'] },
  { key: 'done', label: '처리 완료', statuses: ['ALREADY_APPLIED', 'BOOK_VERIFIED'] },
  { key: 'blocked', label: '반영 불가', statuses: ['NO_CREDIT', 'UNMATCHED', 'INVALID'] },
  { key: 'rejected', label: '미승인', statuses: ['REJECTED'] },
];

/** 상태가 속한 보기. 비참가자(EXCLUDED)처럼 어느 보기에도 없는 상태는 null입니다. */
export function getReviewImportView(status: ReviewImportStatus): ReviewImportView | null {
  return REVIEW_IMPORT_VIEWS.find((view) => view.statuses.includes(status))?.key ?? null;
}

/** 서버가 반영을 허용하는 상태(MATCHED, NEEDS_REVIEW)인지 확인합니다. */
export function isConfirmableRow(row: ImportedReview) {
  return (row.status === 'MATCHED' || row.status === 'NEEDS_REVIEW') && row.candidates.length > 0;
}

/** 미승인(사유 안내)할 수 있는 행: 참가자의 서평 중 아직 반영하지 않았고 미승인하지 않은 행 */
export function canRejectRow(row: ImportedReview) {
  return (
    ['MATCHED', 'NEEDS_REVIEW', 'NO_CREDIT', 'UNMATCHED', 'INVALID'].includes(row.status) &&
    !row.verification
  );
}

/** 서평 본문 글자 수(공백 포함, 앞뒤 공백 제외) */
export function reviewLength(text: string | null | undefined) {
  return [...(text ?? '').trim()].length;
}

/** 서평으로 인정하는 최소 분량(공백 포함) */
export const REVIEW_MIN_LENGTH = 200;

/** 사서가 자주 쓰는 미승인 사유. 고른 뒤 그대로 보내거나 고쳐 쓸 수 있습니다. */
export const REVIEW_REJECTION_PRESETS = [
  '서평 분량이 200자 미만입니다. 200자 이상으로 서평을 보완해 도서관에 다시 저장해 주세요.',
  '책 내용과 관련된 감상이 부족합니다. 읽은 내용과 느낀 점을 담아 서평을 보완해 주세요.',
  '이 책으로 제출한 독서일지를 먼저 제출한 뒤 서평을 다시 저장해 주세요.',
] as const;

/** 반영 불가 사유를 참가자에게 안내할 문장으로 바꿉니다(사서가 고쳐 쓸 수 있는 초안). */
export function suggestRejectionReason(row: ImportedReview) {
  const warning = row.warnings[0] ?? '';
  if (warning.includes('첫 독서일지 제출일'))
    return `${warning.replace('확인할 수 없습니다.', '인정되지 않았습니다.')} 독서일지 제출 이후에 서평을 수정해 도서관에 다시 저장해 주세요.`;
  if (row.status === 'UNMATCHED' || warning.includes('일지가 없습니다'))
    return '이 책으로 제출해 승인된 독서일지가 없어 서평을 인정할 수 없습니다. 독서일지를 먼저 제출해 주세요.';
  if (warning.includes('행사 인정 기간 밖'))
    return '서평 작성·수정 시각이 행사 기간 밖이라 인정되지 않았습니다. 행사 기간 안에 서평을 다시 저장해 주세요.';
  if (reviewLength(row.content) < REVIEW_MIN_LENGTH) return REVIEW_REJECTION_PRESETS[0];
  return warning;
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
