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

/** 보완 안내 초안 한 가지. label은 사서가 고르는 버튼 이름, customized는 관리자가 고쳐 저장한 문구인지입니다. */
export type ReviewGuidanceDraft = {
  key: string;
  label: string;
  text: string;
  applies: boolean;
  customized: boolean;
};

/** 관리자가 고쳐 저장한 경우별 문구(key → 저장본) */
export type SavedGuidanceTexts = Record<
  string,
  { text: string; updatedBy: string; updatedAt: string } | undefined
>;

/** 문구 안에서 행마다 실제 값으로 바뀌는 자리 */
export const GUIDANCE_TOKENS = {
  firstLog: '{첫 일지 날짜}',
  length: '{서평 글자 수}',
} as const;

const RECHECK = '다음 서평 확인 때 다시 확인해 반영합니다.';

/** "2026-01-02" → "1월 2일" */
function monthDay(isoDate: string) {
  const [, month, day] = isoDate.split('-').map(Number);
  return month && day ? `${month}월 ${day}일` : isoDate;
}

type GuidanceFacts = { warnings: string; firstLog?: string; length: number; row: ImportedReview };

/**
 * 보완 안내 경우와 처음 문구. 순서가 작성란의 칩 순서이고, when은 이 행에 맞는 경우인지 판단합니다.
 * 참가자가 도서관 서평을 다시 저장하면 솔라스의 최종 수정 시각이 바뀌어 새 자료로 다시 대조됩니다.
 */
export const REVIEW_GUIDANCE_CASES: {
  key: string;
  label: string;
  /** 자동으로 고르는 조건(관리 화면 설명용) */
  condition: string;
  template: string;
  when: (facts: GuidanceFacts) => boolean;
}[] = [
  {
    key: 'early',
    label: '일지보다 먼저 저장',
    condition: '서평이 첫 독서일지보다 먼저 저장됨',
    template: `독서마라톤은 읽는 과정을 독서일지로 기록하고, 그 기록을 바탕으로 서평을 남긴 경우에 거리를 인정합니다. 이 책의 서평은 첫 독서일지(${GUIDANCE_TOKENS.firstLog})보다 먼저 저장되어 있어 이번 확인에서는 반영되지 않았습니다. 도서관 홈페이지에서 서평을 열어 읽으면서 기록한 내용을 덧붙여 다시 저장해 주시면, ${RECHECK}`,
    when: ({ firstLog }) => !!firstLog,
  },
  {
    key: 'period',
    label: '행사 기간 밖',
    condition: '저장일이 행사 기간 밖',
    template: `서평은 행사 기간 안에 저장된 경우에 거리로 인정합니다. 이 서평은 행사 기간 밖에 저장되어 이번 확인에서는 반영되지 않았습니다. 행사 기간 안에 도서관 홈페이지에서 서평을 열어 다시 저장해 주시면, ${RECHECK}`,
    when: ({ warnings }) => warnings.includes('행사 인정 기간 밖'),
  },
  {
    key: 'noLog',
    label: '독서일지 없음',
    condition: '그 책의 독서일지를 찾지 못함',
    template: `서평은 같은 책으로 제출한 독서일지가 있어야 거리로 인정됩니다. 이 책으로 제출된 독서일지를 찾지 못해 이번 확인에서는 반영되지 않았습니다. 독서일지를 먼저 제출하신 뒤 도서관 홈페이지에서 서평을 한 번 더 저장해 주시면, ${RECHECK}`,
    when: ({ row }) => row.status === 'UNMATCHED',
  },
  {
    key: 'notApproved',
    label: '일지 승인 전',
    condition: '그 책의 독서일지가 아직 승인 전',
    template:
      '이 책의 독서일지가 아직 승인되지 않아 이번 확인에서는 서평을 반영하지 못했습니다. 반려된 일지가 있다면 반려 사유를 확인해 수정해 주세요. 일지가 승인되면 다음 서평 확인 때 이 서평도 함께 확인합니다.',
    when: ({ row, warnings }) =>
      row.status === 'NO_CREDIT' && warnings.includes('확인할 수 있는 일지가 없습니다'),
  },
  {
    key: 'short',
    label: '분량 부족',
    condition: `본문 ${REVIEW_MIN_LENGTH}자 미만`,
    template: `서평은 공백을 포함해 ${REVIEW_MIN_LENGTH}자 이상일 때 거리로 인정합니다. 지금 서평은 ${GUIDANCE_TOKENS.length}자로 기준에 조금 못 미쳐 이번 확인에서는 반영되지 않았습니다. 도서관 홈페이지에서 서평을 열어 읽으며 느낀 점을 더해 다시 저장해 주시면, ${RECHECK}`,
    when: ({ row, length }) => !!row.content && length < REVIEW_MIN_LENGTH,
  },
  {
    key: 'edition',
    label: '다른 책·판본',
    condition: '직접 선택',
    template: `서평을 남긴 도서와 독서일지에 기록한 도서가 서로 달라 같은 책인지 확인하지 못했습니다. 독서일지에 기록한 책(같은 판본)의 도서관 상세 페이지에 서평을 남겨 주시면, ${RECHECK}`,
    when: ({ warnings }) => warnings.includes('자료번호가 다릅니다'),
  },
  {
    key: 'content',
    label: '감상 보완',
    condition: '직접 선택',
    template: `서평에 책을 읽고 느낀 점이 조금 더 담기면 좋겠습니다. 인상 깊었던 장면이나 읽고 나서 달라진 생각을 더해 도서관 홈페이지에 다시 저장해 주시면, ${RECHECK}`,
    when: () => false,
  },
];

function guidanceFacts(row: ImportedReview): GuidanceFacts {
  const warnings = row.warnings.join(' ');
  return {
    warnings,
    firstLog: /첫 독서일지 제출일\((\d{4}-\d{2}-\d{2})\)/.exec(warnings)?.[1],
    length: reviewLength(row.content),
    row,
  };
}

/** 문구 안의 자리를 이 행의 실제 값으로 바꿉니다. */
function tokenValues(facts: GuidanceFacts): [string, string][] {
  return [
    [GUIDANCE_TOKENS.firstLog, facts.firstLog ? monthDay(facts.firstLog) : '첫 독서일지 제출일'],
    [GUIDANCE_TOKENS.length, facts.length.toLocaleString('ko-KR')],
  ];
}

function fillGuidance(template: string, facts: GuidanceFacts) {
  return tokenValues(facts).reduce(
    (text, [token, value]) => text.split(token).join(value),
    template,
  );
}

/** 이 경우에 지금 쓰는 문구(저장본이 있으면 저장본, 없으면 처음 문구). 자리 표시는 그대로입니다. */
export function guidanceTemplate(key: string, saved: SavedGuidanceTexts = {}) {
  return saved[key]?.text ?? REVIEW_GUIDANCE_CASES.find((c) => c.key === key)?.template ?? '';
}

/**
 * 미승인하지 않고 참가자에게 보낼 보완 안내 초안(경우별). 첫 항목이 이 행에 가장 맞는 초안입니다.
 * 관리자가 저장한 문구가 있으면 그 문구로 채웁니다.
 */
export function reviewGuidanceDrafts(
  row: ImportedReview,
  saved: SavedGuidanceTexts = {},
): ReviewGuidanceDraft[] {
  const facts = guidanceFacts(row);
  const drafts = REVIEW_GUIDANCE_CASES.map((item) => ({
    key: item.key,
    label: item.label,
    applies: item.when(facts),
    customized: !!saved[item.key],
    text: fillGuidance(guidanceTemplate(item.key, saved), facts),
  }));
  return [...drafts.filter((d) => d.applies), ...drafts.filter((d) => !d.applies)];
}

/**
 * 작성란에서 고친 문장을 이 경우의 저장용 문구로 바꿉니다. 이 행의 실제 값(첫 일지 날짜, 글자 수)은
 * 다시 자리 표시로 돌려 다른 참가자에게도 맞게 채워지게 합니다. 지금 문구에 있던 자리만 되돌립니다.
 */
export function toGuidanceTemplate(
  key: string,
  text: string,
  row: ImportedReview,
  saved: SavedGuidanceTexts = {},
) {
  const base = guidanceTemplate(key, saved);
  return tokenValues(guidanceFacts(row)).reduce((result, [token, value]) => {
    if (!base.includes(token) || !value) return result;
    // 다른 숫자의 일부("200자"의 "2" 등)는 바꾸지 않습니다.
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return result.replace(new RegExp(`(?<![\\d,])${escaped}(?![\\d,])`, 'g'), token);
  }, text.trim());
}

/** 이 행에 맞는 보완 안내 초안이 있으면 그 문장(없으면 빈 문자열) */
export function suggestGuidance(row: ImportedReview, saved: SavedGuidanceTexts = {}) {
  const best = reviewGuidanceDrafts(row, saved)[0];
  return best?.applies ? best.text : '';
}

/** 첫 독서일지보다 먼저 저장된 서평(일괄 안내 대상 판단용) */
export function isEarlyReviewRow(row: ImportedReview) {
  return row.warnings.some((warning) => warning.includes('첫 독서일지 제출일'));
}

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
