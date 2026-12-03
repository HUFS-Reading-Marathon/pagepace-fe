import { useRef } from 'react';
import { METERS_PER_PAGE } from '../../../constants/reading';
import type { ImportedReview } from '../../../api/reviewImportApi';
import { useModalDialog } from '../../../hooks/useModalDialog';
import {
  formatMeters,
  formatPages,
  getDefaultCandidate,
  sumReviewCredit,
  REVIEW_AUTO_CREDIT_GUIDE,
} from '../../../types/adminReviewImport';

type ReviewImportBulkDialogProps = {
  rows: ImportedReview[];
  progress: { done: number; total: number } | null;
  onCancel: () => void;
  onConfirm: () => void;
};

/** 선택한 반영 가능 서평을 한 번에 반영하기 전에 대상과 합계를 확인하는 창입니다. */
function ReviewImportBulkDialog({
  rows,
  progress,
  onCancel,
  onConfirm,
}: ReviewImportBulkDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const running = progress !== null;
  const { handleBackdropMouseDown } = useModalDialog({
    onClose: () => {
      if (!running) onCancel();
    },
    initialFocusRef: cancelButtonRef,
    restoreFocus: true,
  });
  const totals = sumReviewCredit(rows);
  const books = new Set<number>();

  return (
    <div className="admin-review-bulk__backdrop" onMouseDown={handleBackdropMouseDown}>
      <section
        className="admin-review-bulk"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reviewBulkTitle"
        aria-describedby="reviewBulkDescription"
      >
        <header>
          <h2 id="reviewBulkTitle">
            선택한 서평 {rows.length}건 {totals.meters === 0 ? '먼저 확인' : '반영'}
          </h2>
          <p id="reviewBulkDescription">{REVIEW_AUTO_CREDIT_GUIDE}</p>
        </header>

        <div className="admin-review-bulk__table-wrapper">
          <table>
            <thead>
              <tr>
                <th scope="col">엑셀 행</th>
                <th scope="col">작성자</th>
                <th scope="col">도서</th>
                <th scope="col" className="admin-review-table__number">
                  이번 반영 쪽수
                </th>
                <th scope="col" className="admin-review-table__number">
                  지금 추가할 거리
                </th>
                {totals.pendingMeters > 0 && (
                  <th scope="col" className="admin-review-table__number">
                    대기 일지 승인 시
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const match = getDefaultCandidate(row);
                const duplicate = !!match && books.has(match.participantBookId);
                const candidate = duplicate ? undefined : match;
                if (match) books.add(match.participantBookId);
                return (
                  <tr key={row.id}>
                    <td>{row.sourceRow}</td>
                    <td>
                      {row.memberName} <small>{row.memberNo}</small>
                    </td>
                    <td>
                      {match?.bookTitle ?? row.bookTitle}
                      {duplicate && <small>같은 참가자·도서 중복</small>}
                    </td>
                    <td className="admin-review-table__number">
                      {formatPages(candidate?.uncreditedPages ?? 0)}
                    </td>
                    <td className="admin-review-table__number">
                      {formatMeters(candidate?.distanceToCreditMeter ?? 0)}
                    </td>
                    {totals.pendingMeters > 0 && (
                      <td className="admin-review-table__number">
                        {formatMeters((candidate?.pendingReadPages ?? 0) * METERS_PER_PAGE)}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  합계
                </th>
                <td className="admin-review-table__number">{formatPages(totals.pages)}</td>
                <td className="admin-review-table__number">{formatMeters(totals.meters)}</td>
                {totals.pendingMeters > 0 && (
                  <td className="admin-review-table__number">
                    {formatMeters(totals.pendingMeters)}
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>

        <footer>
          {running && (
            <p className="admin-review-bulk__progress" role="status">
              {progress.done} / {progress.total}건 처리 중
            </p>
          )}
          <button
            ref={cancelButtonRef}
            type="button"
            className="admin-button"
            disabled={running}
            onClick={onCancel}
          >
            취소
          </button>
          <button
            type="button"
            className="admin-button admin-button--primary"
            disabled={running}
            onClick={onConfirm}
          >
            {running
              ? '처리 중…'
              : `${rows.length}건 ${totals.meters === 0 ? '먼저 확인' : '반영'}`}
          </button>
        </footer>
      </section>
    </div>
  );
}

export default ReviewImportBulkDialog;
