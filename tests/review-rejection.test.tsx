import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { AdminReviewTarget } from '../src/api/adminReadingLogApi';
import type { ImportedReview } from '../src/api/reviewImportApi';
import ReviewImportDetailPanel from '../src/components/admin/reviews/ReviewImportDetailPanel';
import ReviewImportTable from '../src/components/admin/reviews/ReviewImportTable';
import {
  INITIAL_REVIEW_SEARCH,
  reviewFilterCounts,
  reviewTargetState,
  visibleReviewTargets,
} from '../src/components/admin/reviews/reviewTargetFilters';
import SearchInput from '../src/components/forms/SearchInput';
import {
  canRejectRow,
  isEarlyReviewRow,
  reviewGuidanceDrafts,
  reviewLength,
  suggestGuidance,
  suggestRejectionReason,
  toGuidanceTemplate,
} from '../src/types/adminReviewImport';

const shortReview: ImportedReview = {
  id: 8,
  sourceRow: 18,
  libraryBookId: 684663,
  bookTitle: '마녀를 잡아라',
  bibliographicInfo: 'Dahl, Roald',
  memberNo: '202601342',
  memberName: '이수빈',
  reviewTitle: '마녀를 잡아라',
  content: '어릴때 자주 읽었던 책인데 오랜만에 다시 읽어보았다. 추억이 새록새록',
  sourceUpdatedAt: '2026-12-09T22:34:00',
  status: 'MATCHED',
  warnings: [],
  verification: null,
  candidates: [
    {
      participantBookId: 31,
      name: '이수빈',
      studentNo: '202601342',
      bookTitle: '마녀를 잡아라',
      libraryBookId: 684663,
      approvedPages: 281,
      uncreditedPages: 281,
      distanceToCreditMeter: 1405,
      matchType: 'LIBRARY_ID',
    },
  ],
};

const rejection = {
  id: 3,
  participantBookId: 31,
  reason: '서평 분량이 200자 미만입니다.',
  rejectedBy: '도서관 담당자',
  rejectedAt: '2026-12-11T09:30:00',
};

function panel(row: ImportedReview) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ReviewImportDetailPanel
        row={row}
        eventId={4}
        position={1}
        total={1}
        busy={false}
        readOnly={false}
        onMove={() => {}}
        onConfirm={async () => {}}
        onReject={async () => {}}
        onCancelRejection={async () => {}}
      />
    </MemoryRouter>,
  );
}

describe('서평 미승인', () => {
  it('짧은 서평은 글자 수와 200자 미만을 표시하고, 승인 옆에 미승인 버튼을 둔다', () => {
    expect(reviewLength(shortReview.content)).toBeLessThan(200);
    const html = panel(shortReview);
    expect(html).toMatch(/본문 \d+자 \(200자 미만\)/);
    expect(html).toContain('>미승인</button>');
    expect(html).toContain('서평 승인 · 1,405m 반영');
  });

  it('미승인한 행은 반영 버튼 없이 안내한 사유와 미승인 취소를 보여 준다', () => {
    const rejected = { ...shortReview, status: 'REJECTED' as const, rejection };
    expect(canRejectRow(rejected)).toBe(false);
    const html = panel(rejected);
    expect(html).toContain('미승인 기록');
    expect(html).toContain('서평 분량이 200자 미만입니다.');
    expect(html).toContain('미승인 취소');
    expect(html).not.toContain('type="submit"');
  });

  it('반영 불가 행은 참가자에게 사유를 안내할 수 있고, 안내 문구 초안을 만든다', () => {
    const early: ImportedReview = {
      ...shortReview,
      status: 'NO_CREDIT',
      candidates: [],
      warnings: [
        '서평 작성일(2026-12-09)이 이 책의 첫 독서일지 제출일(2026-12-10)보다 앞서 확인할 수 없습니다.',
      ],
    };
    expect(canRejectRow(early)).toBe(true);
    expect(panel(early)).toContain('보완 안내');
    expect(panel(early)).toContain('미승인');
    // 보완 안내 초안: 이 행에 맞는 경우(일지보다 먼저 저장)가 먼저, 날짜는 "12월 10일"로 보입니다.
    const drafts = reviewGuidanceDrafts(early);
    expect(drafts[0].key).toBe('early');
    expect(suggestGuidance(early)).toContain('첫 독서일지(12월 10일)보다 먼저 저장되어');
    expect(suggestGuidance(early)).not.toContain('삭제');
    expect(drafts.find((d) => d.key === 'short')?.applies).toBe(true);
    expect(isEarlyReviewRow(early)).toBe(true);
    expect(suggestGuidance({ ...early, warnings: [], content: 'x'.repeat(250) })).toBe('');
    // 보완 안내한 행은 미승인 보기로 가지 않고, 기록 표에 보완 안내로 보입니다.
    const guided: ImportedReview = {
      ...early,
      rejection: {
        id: 9,
        participantBookId: 31,
        reason: suggestGuidance(early),
        rejectedBy: '담당자',
        rejectedAt: '2026-12-11T10:00:00',
        guidance: true,
      },
    };
    const guidedHtml = panel(guided);
    expect(guidedHtml).toContain('보완 안내 기록');
    expect(guidedHtml).toContain('보완 안내 취소');
    expect(guidedHtml).not.toContain('미승인 기록');
    expect(suggestRejectionReason(early)).toContain('인정되지 않았습니다.');
    expect(suggestRejectionReason(early)).toContain('다시 저장해 주세요');
    expect(
      suggestRejectionReason({
        ...early,
        status: 'UNMATCHED',
        warnings: ['이 참가자에게 제출된 독서일지가 없습니다.'],
      }),
    ).toContain('독서일지를 먼저 제출해 주세요');
    // 이미 반영한 원문은 미승인 대신 인정 취소 절차를 씁니다.
    expect(
      canRejectRow({
        ...shortReview,
        status: 'ALREADY_APPLIED',
        verification: {
          id: 1,
          participantBookId: 31,
          creditedPages: 281,
          creditedDistanceMeter: 1405,
          verifiedBy: '담당자',
          verifiedAt: '2026-12-11T09:00:00',
          alreadyApplied: true,
        },
      }),
    ).toBe(false);
  });

  it('미승인 보기 표는 안내한 사유와 처리자를 보여 준다', () => {
    const html = renderToStaticMarkup(
      <ReviewImportTable
        view="rejected"
        rows={[{ ...shortReview, status: 'REJECTED', rejection }]}
        activeRowId={null}
        selectedIds={[]}
        busy={false}
        readOnly={false}
        emptyMessage=""
        sort={{ column: 'sourceRow', direction: 'ascending' }}
        onSort={() => {}}
        onSelectRow={() => {}}
        onToggleRow={() => {}}
        onToggleAll={() => {}}
      />,
    );
    expect(html).toContain('안내한 사유');
    expect(html).toContain('서평 분량이 200자 미만입니다.');
    expect(html).toContain('도서관 담당자');
    expect(html).not.toContain('type="checkbox"');
  });

  it('개별 확인 목록에서 미승인 대상은 확인 대기에서 빠지고 미승인으로 따로 센다', () => {
    const base = {
      participationId: 1,
      userId: 1,
      userName: '이수빈',
      studentNo: '202601342',
      author: null,
      approvedReadPages: 281,
      distanceToCreditMeter: 1405,
      reviewSearchUrl: null,
      reviewSubmittedAt: null,
      reviewVerifiedAt: null,
    };
    const targets: AdminReviewTarget[] = [
      { ...base, participantBookId: 1, bookTitle: '대기', reviewVerified: false },
      { ...base, participantBookId: 2, bookTitle: '미승인', reviewVerified: false, rejection },
      { ...base, participantBookId: 3, bookTitle: '완료', reviewVerified: true },
    ];
    expect(targets.map(reviewTargetState)).toEqual(['pending', 'rejected', 'verified']);
    expect(reviewFilterCounts(targets)).toEqual({ pending: 1, rejected: 1, verified: 1, all: 3 });
    expect(visibleReviewTargets(targets, INITIAL_REVIEW_SEARCH).map((t) => t.bookTitle)).toEqual([
      '대기',
    ]);
    expect(
      visibleReviewTargets(targets, { ...INITIAL_REVIEW_SEARCH, filter: 'rejected' }).map(
        (t) => t.bookTitle,
      ),
    ).toEqual(['미승인']);
  });
});

describe('검색어 입력', () => {
  it('주소에 담긴 검색어로 시작하는 검색 입력을 그린다', () => {
    const html = renderToStaticMarkup(
      <SearchInput
        aria-label="서평 확인 대상 검색"
        value="마녀를 잡아라"
        onValueChange={() => {}}
      />,
    );
    expect(html).toContain('type="search"');
    expect(html).toContain('value="마녀를 잡아라"');
    expect(html).toContain('aria-label="서평 확인 대상 검색"');
  });

  it('관리자가 고쳐 저장한 보완 안내 문구(B안)가 이후 초안과 일괄 안내에 쓰인다', () => {
    const early: ImportedReview = {
      ...shortReview,
      status: 'NO_CREDIT',
      candidates: [],
      warnings: [
        '서평 작성일(2026-12-09)이 이 책의 첫 독서일지 제출일(2026-12-10)보다 앞서 확인할 수 없습니다.',
      ],
    };
    // 작성란에서 A안을 고친 문장 → 이 행의 날짜·글자 수는 자리 표시로 되돌려 저장합니다.
    const edited = suggestGuidance(early).replace('독서마라톤은', '[B안] 독서마라톤은');
    const template = toGuidanceTemplate('early', edited, early);
    expect(template).toContain('[B안]');
    expect(template).toContain('첫 독서일지({첫 일지 날짜})');
    expect(template).not.toContain('12월 10일');
    const saved = {
      early: { text: template, updatedBy: '담당자', updatedAt: '2026-12-11T14:00:00' },
    };
    // 다른 참가자(첫 일지 11월 3일)에게는 그 날짜로 채워집니다.
    const other: ImportedReview = {
      ...early,
      id: 99,
      warnings: [
        '서평 작성일(2026-11-01)이 이 책의 첫 독서일지 제출일(2026-11-03)보다 앞서 확인할 수 없습니다.',
      ],
    };
    expect(suggestGuidance(other, saved)).toContain('[B안]');
    expect(suggestGuidance(other, saved)).toContain('첫 독서일지(11월 3일)');
    const drafts = reviewGuidanceDrafts(other, saved);
    expect(drafts.find((d) => d.key === 'early')?.customized).toBe(true);
    expect(drafts.find((d) => d.key === 'short')?.customized).toBe(false);
    // 글자 수 자리는 다른 숫자("200자")를 건드리지 않습니다.
    const tiny: ImportedReview = { ...early, content: '짧음' };
    const shortText = reviewGuidanceDrafts(tiny).find((d) => d.key === 'short')!.text;
    expect(shortText).toContain('지금 서평은 2자로');
    const shortTemplate = toGuidanceTemplate('short', shortText, tiny);
    expect(shortTemplate).toContain('200자 이상');
    expect(shortTemplate).toContain('지금 서평은 {서평 글자 수}자로');
    // 저장본이 없으면 처음 문구(A안)입니다.
    expect(suggestGuidance(other)).not.toContain('[B안]');
  });
});
