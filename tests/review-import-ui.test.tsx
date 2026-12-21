import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import ReviewImportBulkDialog from '../src/components/admin/reviews/ReviewImportBulkDialog';
import ReviewImportDetailPanel from '../src/components/admin/reviews/ReviewImportDetailPanel';
import ReviewImportTable from '../src/components/admin/reviews/ReviewImportTable';
import {
  uploadReviewExcel,
  confirmImportedReview,
  type ImportedReview,
} from '../src/api/reviewImportApi';
import { apiRequest } from '../src/api/apiClient';
import {
  compareReviewTime,
  verifyAdminReview,
  type AdminReviewTarget,
} from '../src/api/adminReadingLogApi';
import {
  REVIEW_IMPORT_VIEWS,
  getReviewImportView,
  isBulkConfirmableRow,
  isConfirmableRow,
  matchesReviewImportKeyword,
} from '../src/types/adminReviewImport';
vi.mock('../src/api/apiClient', () => ({ apiRequest: vi.fn(), ApiError: class extends Error {} }));
const row: ImportedReview = {
  id: 4,
  sourceRow: 2,
  libraryBookId: 1,
  bookTitle: 'book',
  bibliographicInfo: 'author',
  memberNo: '001234567',
  memberName: '테스트',
  reviewTitle: '서평',
  content: '<script>alert(1)</script>',
  sourceUpdatedAt: '2026-01-04T07:37:13',
  status: 'MATCHED',
  warnings: [],
  verification: null,
  candidates: [
    {
      participantBookId: 9,
      name: '테스트',
      studentNo: '001234567',
      bookTitle: 'book',
      libraryBookId: 1,
      approvedPages: 200,
      uncreditedPages: 87,
      distanceToCreditMeter: 435,
      matchType: 'LIBRARY_ID',
    },
  ],
};

function renderPanel(target: ImportedReview, readOnly = false) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ReviewImportDetailPanel
        row={target}
        eventId={7}
        position={1}
        total={1}
        busy={false}
        readOnly={readOnly}
        onMove={() => {}}
        onConfirm={async () => {}}
      />
    </MemoryRouter>,
  );
}

function renderTable(view: 'ready' | 'review', rows: ImportedReview[]) {
  return renderToStaticMarkup(
    <ReviewImportTable
      view={view}
      rows={rows}
      activeRowId={null}
      selectedIds={[]}
      busy={false}
      readOnly={false}
      emptyMessage="없음"
      onSelectRow={() => {}}
      onToggleRow={() => {}}
      onToggleAll={() => {}}
      sort={{ column: 'sourceRow', direction: 'ascending' }}
      onSort={() => {}}
    />,
  );
}

afterEach(() => vi.clearAllMocks());
describe('솔라스 자료 대조 기능', () => {
  it('원문 HTML을 실행하지 않고 이번에 인정할 쪽수와 거리를 보여 준다', () => {
    const html = renderPanel(row);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('200쪽');
    expect(html).toContain('435m');
    expect(html).not.toContain('113쪽');
    expect(html).toContain('이번에 추가할 거리');
    expect(html).toContain('승인될 때마다 거리에 자동 반영됩니다');
    expect(html).toContain('001234567');
    expect(html).not.toMatch(/<button type="submit"[^>]*disabled=""/);
  });
  it('솔라스 값과 PagePace 기록을 항목별로 대조해 일치 여부를 표시한다', () => {
    const html = renderPanel({
      ...row,
      status: 'NEEDS_REVIEW',
      memberName: '다른이름',
      warnings: ['회원번호는 같지만 이름이 다릅니다. 작성자를 확인해 주세요.'],
    });
    expect(html).toContain('서평 원문');
    expect(html).toContain('반영할 도서 선택');
    expect(html).toContain('이 참가자의 도서 선택');
    expect(html).toContain('확인 사항');
    expect(html).toContain('도서 또는 작성자를 확인한 근거 (선택)');
  });
  it('검토 메모 없이도 확인한 도서는 반영할 수 있고 새 거리 0m에서는 승인을 막는다', () => {
    const warning = renderPanel({ ...row, warnings: ['작성자 확인'] });
    expect(warning).not.toMatch(/<textarea[^>]*required/);
    expect(warning).not.toMatch(/<button type="submit"[^>]*disabled=""/);
    const zero = {
      ...row,
      candidates: [{ ...row.candidates[0], uncreditedPages: 0, distanceToCreditMeter: 0 }],
    };
    expect(renderPanel(zero)).toContain('현재 새로 반영할 거리가 없습니다.');
    expect(renderPanel(zero)).toMatch(/<button type="submit"[^>]*disabled=""/);
    expect(isBulkConfirmableRow(zero)).toBe(false);
  });
  it('첫 일지가 검토 대기면 지금 0m에 서평을 먼저 승인하고 대기가 모두 승인될 때의 거리를 표기한다', () => {
    const first = {
      ...row,
      candidates: [
        {
          ...row.candidates[0],
          approvedPages: 0,
          uncreditedPages: 0,
          distanceToCreditMeter: 0,
          approvedLogCount: 0,
          pendingLogCount: 1,
          pendingReadPages: 24,
        },
      ],
    };
    const html = renderPanel(first);
    expect(html).toContain('제출된 독서일지 1건 · 24쪽 (검토 대기)');
    expect(html).toContain('서평 먼저 승인');
    expect(html).toContain('120m');
    expect(html).not.toMatch(/<button type="submit"[^>]*disabled=""/);
    expect(isBulkConfirmableRow(first)).toBe(true);
    expect(isBulkConfirmableRow({ ...first, status: 'BOOK_VERIFIED' })).toBe(false);
    const mixed = renderPanel({
      ...row,
      candidates: [
        { ...row.candidates[0], approvedLogCount: 2, pendingLogCount: 1, pendingReadPages: 12 },
      ],
    });
    expect(mixed).toContain('제출된 독서일지 3건 · 승인 2건 (200쪽) · 검토 대기 1건 (12쪽)');
    expect(mixed).toContain('60m');
    const approved = renderPanel({
      ...row,
      candidates: [
        { ...row.candidates[0], approvedLogCount: 2, pendingLogCount: 0, pendingReadPages: 0 },
      ],
    });
    expect(approved).toContain('제출된 독서일지 2건 · 200쪽');
    expect(approved).not.toContain('검토 대기 0건');
  });
  it('일괄 확인창은 대기만 있는 서평의 현재 0m와 승인 시 거리를 구분하고 같은 책을 두 번 더하지 않는다', () => {
    const first: ImportedReview = {
      ...row,
      candidates: [
        {
          ...row.candidates[0],
          approvedPages: 0,
          uncreditedPages: 0,
          distanceToCreditMeter: 0,
          approvedLogCount: 0,
          pendingLogCount: 1,
          pendingReadPages: 24,
        },
      ],
    };
    const html = renderToStaticMarkup(
      <ReviewImportBulkDialog
        rows={[first, { ...first, id: 99 }]}
        progress={null}
        onCancel={() => {}}
        onConfirm={() => {}}
      />,
    );
    expect(html).toContain('2건 먼저 확인');
    expect(html).toContain('대기 일지 승인 시');
    expect(html).toContain('120m');
    expect(html).not.toContain('240m');
    expect(html).toContain('같은 참가자·도서 중복');
  });
  it('처리 완료에서는 승인 당시 반영량과 이후 일지 자동 반영을 구별한다', () => {
    const verification = {
      id: 15,
      participantBookId: 9,
      creditedPages: 87,
      creditedDistanceMeter: 435,
      verifiedBy: '관리자',
      verifiedAt: '2026-01-04T08:00:00',
      alreadyApplied: true,
    };
    const done = renderPanel({ ...row, candidates: [], status: 'ALREADY_APPLIED', verification });
    expect(done).toContain('승인 당시 반영');
    expect(done).toContain('87쪽');
    expect(done).toContain('435m');
    expect(done).toContain('승인될 때마다 거리에 자동 반영됩니다');
    expect(done).not.toContain('이번에 추가할 거리');
    const revoked = renderPanel({ ...row, candidates: [], status: 'NO_CREDIT', verification });
    expect(revoked).toContain('취소 전 반영');
    expect(revoked).not.toContain('자동 반영됩니다');
  });
  it('도서관 서지 JSON을 자연어로 읽고 같은 자료번호의 부제 차이는 정상 처리한다', () => {
    const html = renderPanel({
      ...row,
      bookTitle: '모순 : 양귀자 소설',
      bibliographicInfo: '{"PERSONAL_NAME":"양귀자","PAGE":"315 p.","HEIGHT":"23 cm"}',
      candidates: [{ ...row.candidates[0], bookTitle: '모순' }],
    });
    expect(html).toContain('저자 양귀자 · 분량 315쪽');
    expect(html).not.toContain('PERSONAL_NAME');
    expect(html).toContain('도서관 자료번호 일치');
    expect(html).not.toContain('도서 또는 작성자를 확인한 근거');
    expect(html).not.toMatch(/<button type="submit"[^>]*disabled=""/);
  });
  it('수동 선택은 단일 후보여도 사전 선택하지 않고 일괄 반영에서도 제외한다', () => {
    const manual: ImportedReview = {
      ...row,
      status: 'NEEDS_REVIEW',
      warnings: ['자료번호 확인'],
      candidates: [{ ...row.candidates[0], matchType: 'MANUAL_SELECTION' }],
    };
    const html = renderPanel(manual);
    expect(html).toContain('<option value="0" selected="">이 참가자의 도서 선택</option>');
    expect(html).toMatch(/<button type="submit"[^>]*disabled=""/);
    expect(isBulkConfirmableRow(manual)).toBe(false);
  });
  it('별도 제목 없이 제공된 서평은 원문을 한 번만 보여 준다', () => {
    const text = '책을 읽고 남긴 짧은 감상입니다.';
    const html = renderPanel({ ...row, reviewTitle: '', content: text });
    expect(html.split(text)).toHaveLength(2);
    expect(html).not.toContain('제목 없음');
  });
  it('제외된 비참가자 행은 어느 보기에도 넣지 않고 원문과 반영 버튼을 보여 주지 않는다', () => {
    const excluded: ImportedReview = {
      ...row,
      status: 'EXCLUDED',
      libraryBookId: null,
      bookTitle: null,
      memberNo: null,
      memberName: null,
      content: null,
      candidates: [],
      warnings: ['이 행사 비참가자입니다.'],
    };
    // 비참가자 보기는 없앴습니다. 거리와 관계없는 행이라 어느 보기에도 넣지 않습니다.
    expect(getReviewImportView('EXCLUDED')).toBeNull();
    expect(REVIEW_IMPORT_VIEWS.map((view) => view.key)).toEqual([
      'ready',
      'review',
      'done',
      'blocked',
      'rejected',
    ]);
    expect(getReviewImportView('REJECTED')).toBe('rejected');
    expect(isConfirmableRow(excluded)).toBe(false);
    const html = renderPanel(excluded);
    expect(html).toContain('엑셀 2행');
    expect(html).toContain('이 행사 비참가자입니다.');
    for (const value of ['서평 원문', '대조 결과', 'type="submit"'])
      expect(html).not.toContain(value);
  });
  it('미일치 또는 이미 처리한 행에 반영 버튼을 제공하지 않는다', () => {
    for (const status of [
      'UNMATCHED',
      'INVALID',
      'NO_CREDIT',
      'BOOK_VERIFIED',
      'ALREADY_APPLIED',
    ] as const) {
      const html = renderPanel({ ...row, status, candidates: [] });
      expect(html).not.toContain('type="submit"');
    }
  });
  it('경고 없이 후보가 하나인 일치 행만 여러 건 반영 대상으로 고를 수 있다', () => {
    expect(isBulkConfirmableRow(row)).toBe(true);
    expect(isBulkConfirmableRow({ ...row, status: 'NEEDS_REVIEW', warnings: ['확인'] })).toBe(
      false,
    );
    expect(
      isBulkConfirmableRow({
        ...row,
        candidates: [row.candidates[0], { ...row.candidates[0], participantBookId: 10 }],
      }),
    ).toBe(false);

    const readyHtml = renderTable('ready', [row]);
    expect(readyHtml).toContain('type="checkbox"');
    expect(readyHtml).toContain('435m');
    expect(renderTable('review', [{ ...row, status: 'NEEDS_REVIEW' }])).not.toContain(
      'type="checkbox"',
    );
  });
  it('상세 창은 위에 제목·위치·이전·다음·닫기, 아래에 자동 이동·반영 버튼을 고정한다', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ReviewImportDetailPanel
          row={{
            ...row,
            status: 'NEEDS_REVIEW',
            warnings: ['도서명이 다릅니다.'],
            candidates: row.candidates.map((c) => ({ ...c, matchType: 'MANUAL_SELECTION' })),
          }}
          eventId={7}
          position={3}
          total={12}
          busy={false}
          readOnly={false}
          autoNext={{ checked: true, onChange: () => {} }}
          initialNote="판본만 다름"
          onMove={() => {}}
          onClose={() => {}}
          onConfirm={async () => {}}
        />
      </MemoryRouter>,
    );
    const head = html.match(/<header class="admin-review-dialog__head">([\s\S]*?)<\/header>/)![1];
    expect(head).toContain('서평 대조 상세');
    expect(head).toContain('3 / 12');
    for (const label of ['이전 대상', '다음 대상', '닫기']) expect(head).toContain(`>${label}</a>`);
    const foot = html.match(/<footer class="admin-review-dialog__foot">([\s\S]*?)<\/footer>/)![1];
    expect(foot).not.toContain('원문 확인');
    expect(foot).toContain('반영 후 다음 대상으로 이동');
    expect(foot).toMatch(/<button type="submit"[^>]*disabled=""/);
    // 작성 중이던 검토 메모를 다시 그려도 이어서 보여 주고, 메모 칸은 본문(스크롤 영역)에 둡니다.
    expect(html).toMatch(/<div class="admin-review-dialog__body">[\s\S]*판본만 다름<\/textarea>/);
    expect(html).toContain('도서 또는 작성자를 확인한 근거 (선택)');
  });
  it('현재 보기에서 빠진 행(방금 반영한 행)은 위치 없이 보여 주고 이전·다음을 끈다', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ReviewImportDetailPanel
          row={{ ...row, status: 'ALREADY_APPLIED', candidates: [] }}
          eventId={7}
          position={null}
          total={5}
          busy={false}
          readOnly={false}
          onMove={() => {}}
          onClose={() => {}}
          onConfirm={async () => {}}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('현재 보기·검색 조건에 포함되지 않은 행입니다.');
    expect(html).toMatch(/aria-disabled="true"[^>]*>이전 대상<\/a>/);
    expect(html).toMatch(/aria-disabled="true"[^>]*>다음 대상<\/a>/);
    expect(html).not.toContain('admin-review-dialog__foot');
  });
  it('표의 행마다 상세 보기 버튼을 두고, 전체 선택은 이 쪽의 반영 가능 행만 고른다', () => {
    const html = renderTable('ready', [row]);
    expect(html).toContain('aria-label="이 쪽의 반영 가능 서평 전체 선택"');
    expect(html).toMatch(/<a [^>]*id="review-import-row-4"[^>]*>상세 보기<\/a>/);
    expect(html).not.toContain('tabindex="0"');
  });
  it('엑셀 행 번호·작성자·회원번호·도서명으로 대조 결과를 찾는다', () => {
    expect(matchesReviewImportKeyword(row, '2')).toBe(true);
    expect(matchesReviewImportKeyword(row, '테스트')).toBe(true);
    expect(matchesReviewImportKeyword(row, '0012')).toBe(true);
    expect(matchesReviewImportKeyword(row, 'BOOK')).toBe(true);
    expect(matchesReviewImportKeyword(row, '없는 값')).toBe(false);
  });
  it('업로드는 선택한 행사와 FormData로 보내고 boundary를 직접 설정하지 않는다', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ id: 5 });
    const file = new File(['test'], 'export.xlsx');
    await uploadReviewExcel(7, file);
    const [url, options] = vi.mocked(apiRequest).mock.calls[0];
    expect(url).toContain('eventId=7');
    expect(options?.body).toBeInstanceOf(FormData);
    expect(options?.headers).toBeUndefined();
    expect((options?.body as FormData).get('file')).toBeInstanceOf(File);
  });
  it('최종 확인은 행사·업로드·원본 행과 미리보기 승인량을 함께 전송한다', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ id: 8 });
    const request = {
      participantBookId: 9,
      expectedApprovedPages: 200,
      expectedUncreditedPages: 87,
      note: '확인',
    };
    await confirmImportedReview(7, 5, 4, request);
    expect(apiRequest).toHaveBeenCalledWith(
      '/api/admin/review-imports/5/rows/4/confirm?eventId=7',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(request) }),
    );
  });
});

describe('관리자 서평 확인', () => {
  const target: AdminReviewTarget = {
    participantBookId: 1,
    participationId: 1,
    userId: 1,
    userName: '참가자',
    studentNo: '001234567',
    bookTitle: '기록하는 숲',
    author: null,
    approvedReadPages: 87,
    distanceToCreditMeter: 435,
    reviewSubmittedAt: null,
    reviewVerifiedAt: null,
    reviewVerified: false,
    reviewSearchUrl: null,
  };
  it('제출 시각이 없는 솔라스 확인 건은 확인 시각으로 정렬하고 시각을 모르는 건은 항상 마지막에 둔다', () => {
    const reviews = [
      { ...target, participantBookId: 2, reviewSubmittedAt: '2026-11-20T11:00:00' },
      target,
      { ...target, participantBookId: 3, reviewVerifiedAt: '2026-11-20T10:00:00' },
      { ...target, participantBookId: 4, reviewVerifiedAt: '2026-11-20T10:00:00' },
    ];
    expect([...reviews].sort(compareReviewTime).map((r) => r.participantBookId)).toEqual([
      3, 4, 2, 1,
    ]);
    expect(
      [...reviews].sort((a, b) => compareReviewTime(a, b, -1)).map((r) => r.participantBookId),
    ).toEqual([2, 3, 4, 1]);
  });
  it('수동 확인은 원문 시각·본문과 조회 당시 누적값을 JSON으로 전송하고 실제 남은 분량을 반환한다', async () => {
    const evidence = {
      sourceUpdatedAt: '2026-11-20T10:15:23',
      sourceContent: '도서관의 서평 본문',
      expectedApprovedPages: 87,
      expectedUncreditedPages: 87,
    };
    const result = { ...target, distanceToCreditMeter: 0 };
    vi.mocked(apiRequest).mockResolvedValue(result);
    await expect(verifyAdminReview(1, evidence)).resolves.toEqual(result);
    expect(apiRequest).toHaveBeenCalledWith('/api/admin/reading-logs/review-targets/1/verify', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evidence),
    });
  });
});
