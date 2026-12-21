import { previewNoticeMail } from '../../../api/noticeMailApi';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { AdminReviewTarget } from '../../../api/adminReadingLogApi';
import type { ImportedReview, ReviewConfirmation } from '../../../api/reviewImportApi';
import { reviewBibliography } from './reviewBibliography';
import AdminActionLink from '../table/AdminActionLink';
import {
  formatMeters,
  formatPages,
  formatSourceTime,
  REVIEW_AUTO_CREDIT_GUIDE,
  REVIEW_MIN_LENGTH,
  canConfirmCandidate,
  canRejectRow,
  reviewGuidanceDrafts,
  type SavedGuidanceTexts,
  toGuidanceTemplate,
  reviewLength,
  suggestGuidance,
  suggestRejectionReason,
  getDefaultCandidate,
  isConfirmableRow,
  normalizeForCompare,
} from '../../../types/adminReviewImport';
import { formatKoDateTime24 } from '../../../utils/date';
import ApprovedBookLogs from './ApprovedBookLogs';
import ReviewNoticeRecord from './ReviewNoticeRecord';
import ReviewRejectionForm from './ReviewRejectionForm';
import ReviewImportStatusBadge from './ReviewImportStatusBadge';

type ReviewImportDetailPanelProps = {
  row: ImportedReview;
  verifiedBook?: AdminReviewTarget;
  eventId: number;
  /** 현재 보기·검색 조건에서의 위치(1부터). 조건에서 빠진 행(방금 반영한 행 등)이면 null */
  position: number | null;
  total: number;
  busy: boolean;
  readOnly: boolean;
  /** 상세 창 안에서 보여 줄 처리 결과·오류 */
  feedback?: { message: string; isError: boolean } | null;
  /** 반영 후 다음 대상으로 이동 옵션 (반영할 수 있는 행에서만) */
  autoNext?: { checked: boolean; onChange: (checked: boolean) => void };
  links?: { previous?: string; next?: string; close: string };
  onMove: (offset: -1 | 1) => void;
  onClose?: () => void;
  onConfirm: (row: ImportedReview, request: ReviewConfirmation) => Promise<void>;
  /** 미승인하고 사유를 안내하거나(guidance=false), 미승인 없이 보완할 점만 안내합니다(guidance=true). */
  onReject?: (
    row: ImportedReview,
    reason: string,
    participantBookId: number | null,
    notify: boolean,
    guidance: boolean,
  ) => Promise<void>;
  /** 잘못 처리한 미승인·보완 안내를 취소합니다. */
  onCancelRejection?: (row: ImportedReview) => Promise<void>;
  /** 관리자가 저장한 보완 안내 문구와 저장·되돌리기(자리 표시가 있는 문구로 저장합니다) */
  guidance?: {
    saved: SavedGuidanceTexts;
    onSave: (key: string, template: string) => Promise<void>;
    onReset: (key: string) => Promise<void>;
  };
  /** 이전에 작성하던 검토 메모 (반영 실패 후 다시 그려져도 이어서 씁니다) */
  initialNote?: string;
  /** 작성 중인 검토 메모 (닫거나 이동할 때 확인) */
  onNoteChange?: (note: string) => void;
};

function StatusGuide({ row, eventId }: { row: ImportedReview; eventId: number }) {
  if (row.status === 'BOOK_VERIFIED') {
    return (
      <p className="admin-review-detail__guide">
        이 책은 다른 서평으로 이미 승인되었습니다. {REVIEW_AUTO_CREDIT_GUIDE}
      </p>
    );
  }

  if (row.status === 'UNMATCHED') {
    return (
      <p className="admin-review-detail__guide">
        이 참가자가 제출한 독서일지에서 이 책을 찾지 못했습니다. 제출한 도서와 판본을 확인해 주세요.{' '}
        <Link to={`/admin/logs?eventId=${eventId}`}>독서일지 검토로 이동</Link>
      </p>
    );
  }

  if (row.status === 'NO_CREDIT' && row.verification) {
    return (
      <p className="admin-review-detail__guide">
        인정을 취소한 서평입니다. 다시 인정하려면 개별 확인 탭의 서평 인정 이력에서 사유를 남겨
        주세요.
      </p>
    );
  }

  return null;
}

/** 엑셀 한 행의 대조 내용, 서평 원문, 인정 계산을 보여 주고 거리 반영을 처리합니다. */
function ReviewImportDetailPanel({
  row,
  verifiedBook,
  eventId,
  position,
  total,
  busy,
  readOnly,
  feedback = null,
  autoNext,
  links,
  onMove,
  onClose,
  onConfirm,
  onReject,
  onCancelRejection,
  guidance,
  initialNote = '',
  onNoteChange,
}: ReviewImportDetailPanelProps) {
  const [rejecting, setRejecting] = useState<false | 'reject' | 'guide'>(false);
  // 이미 미승인·안내한 행은 기록에서 취소한 뒤 다시 처리합니다.
  const rejectable = !!onReject && canRejectRow(row) && !row.rejection;
  const length = reviewLength(row.content);
  const heading = useRef<HTMLHeadingElement>(null);
  const [candidateId, setCandidateId] = useState(() =>
    // 확인필요여도 자료번호·제목으로 찾은 후보가 하나뿐이면(세트는 한 권으로 묶임) 미리 골라 둡니다.
    // 수동 선택 후보는 관리자가 직접 고릅니다.
    row.status === 'MATCHED' ||
    (row.status === 'NEEDS_REVIEW' && getDefaultCandidate(row)?.matchType !== 'MANUAL_SELECTION')
      ? (getDefaultCandidate(row)?.participantBookId ?? 0)
      : 0,
  );
  const [note, setNote] = useState(initialNote);
  const candidate = row.candidates.find((item) => item.participantBookId === candidateId);
  const bibliography = reviewBibliography(row.bibliographicInfo);
  const confirmable = isConfirmableRow(row);
  const showNote = row.status === 'NEEDS_REVIEW' || row.warnings.length > 0;
  const canSubmit =
    confirmable && !readOnly && !busy && !!candidate && canConfirmCandidate(candidate);

  useEffect(() => {
    onNoteChange?.(note);
  }, [note, onNoteChange]);
  // 다른 행으로 바뀌면 제목으로 초점을 옮겨, 화면 낭독기와 키보드 사용자가 새 행에서 시작하게 합니다.
  useEffect(() => {
    heading.current?.focus();
  }, [row.id]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !candidate) return;

    await onConfirm(row, {
      participantBookId: candidate.participantBookId,
      expectedApprovedPages: candidate.approvedPages,
      expectedUncreditedPages: candidate.uncreditedPages,
      expectedPendingLogCount: candidate.pendingLogCount,
      expectedPendingReadPages: candidate.pendingReadPages,
      note: note.trim(),
    });
  };

  const hint = readOnly
    ? '결과가 확정된 회차입니다.'
    : !candidate
      ? '반영할 참가 도서를 선택해 주세요.'
      : !canConfirmCandidate(candidate)
        ? '현재 새로 반영할 거리가 없습니다.'
        : '';

  return (
    <form
      className="admin-review-dialog__form admin-review-detail"
      aria-labelledby="reviewImportDetailTitle"
      onSubmit={submit}
    >
      <header className="admin-review-dialog__head">
        <h2 id="reviewImportDetailTitle" ref={heading} tabIndex={-1}>
          서평 대조 상세
        </h2>
        <div className="admin-review-dialog__nav">
          {position !== null && (
            <span className="admin-review-dialog__position">
              {position.toLocaleString('ko-KR')} / {total.toLocaleString('ko-KR')}
            </span>
          )}
          <AdminActionLink
            href={links?.previous ?? '?'}
            className="admin-button"
            disabled={position === null || position <= 1 || busy}
            onActivate={() => onMove(-1)}
          >
            이전 대상
          </AdminActionLink>
          <AdminActionLink
            href={links?.next ?? '?'}
            className="admin-button"
            disabled={position === null || position >= total || busy}
            onActivate={() => onMove(1)}
          >
            다음 대상
          </AdminActionLink>
          {onClose && (
            <AdminActionLink
              href={links?.close ?? '?'}
              className="admin-button admin-review-dialog__close"
              disabled={busy}
              onActivate={onClose}
            >
              닫기
            </AdminActionLink>
          )}
        </div>
      </header>

      <div className="admin-review-dialog__body">
        <div className="admin-review-dialog__who">
          <strong>{row.memberName || '이름 없음'}</strong>
          <span>{row.memberNo || '회원번호 없음'}</span>
          <span>엑셀 {row.sourceRow}행</span>
          <ReviewImportStatusBadge status={row.status} />
        </div>
        {position === null && (
          <p className="admin-review-dialog__out">
            현재 보기·검색 조건에 포함되지 않은 행입니다. 이전·다음 이동은 조건 안에서만 가능합니다.
          </p>
        )}
        {feedback && (
          <p
            className={`admin-feedback admin-review-dialog__feedback${feedback.isError ? ' admin-feedback--error' : ''}`}
            role={feedback.isError ? 'alert' : 'status'}
          >
            {feedback.message}
          </p>
        )}
        {row.warnings.length > 0 && (
          <div
            className={`admin-review-detail__warnings${confirmable ? '' : ' is-blocked'}`}
            role="note"
          >
            <strong>{confirmable ? '확인 사항' : '반영할 수 없는 이유'}</strong>
            <ul>
              {row.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        <StatusGuide row={row} eventId={eventId} />

        {row.status !== 'EXCLUDED' && (
          <section className="admin-review-detail__section" aria-labelledby="reviewSourceTitle">
            <h3 id="reviewSourceTitle">서평 원문</h3>
            <div className="admin-review-detail__source">
              <div className="admin-review-detail__source-head">
                <strong>{row.bookTitle || '도서명 없음'}</strong>
                <span>
                  최종 수정 {formatSourceTime(row.sourceUpdatedAt)} ·{' '}
                  <span
                    className={
                      length < REVIEW_MIN_LENGTH
                        ? 'admin-review-detail__length is-short'
                        : undefined
                    }
                  >
                    본문 {length.toLocaleString('ko-KR')}자
                    {length < REVIEW_MIN_LENGTH && ` (${REVIEW_MIN_LENGTH}자 미만)`}
                  </span>
                </span>
              </div>
              {bibliography && <p className="admin-review-detail__biblio">{bibliography}</p>}
              {row.reviewTitle && row.reviewTitle !== row.content && (
                <strong className="admin-review-detail__review-title">{row.reviewTitle}</strong>
              )}
              <p className="admin-review-detail__content">{row.content || '본문 없음'}</p>
            </div>
          </section>
        )}

        {confirmable && (
          <section className="admin-review-detail__section" aria-labelledby="reviewCompareTitle">
            <h3 id="reviewCompareTitle">참가자 도서</h3>
            {row.status === 'NEEDS_REVIEW' && (
              <label className="admin-review-detail__choose">
                반영할 도서 선택
                <select
                  value={candidateId}
                  disabled={busy || readOnly}
                  onChange={(e) => setCandidateId(Number(e.target.value))}
                >
                  <option value={0}>이 참가자의 도서 선택</option>
                  {row.candidates.map((item) => (
                    <option key={item.participantBookId} value={item.participantBookId}>
                      {item.bookTitle}
                      {item.author && ` · ${item.author}`} ·{' '}
                      {item.approvedPages > 0
                        ? formatPages(item.approvedPages)
                        : `검토 대기 ${formatPages(item.pendingReadPages ?? 0)}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {candidate && (
              <div className="admin-review-detail__match">
                <strong>{candidate.bookTitle}</strong>
                {(candidate.author || candidate.publisher || candidate.isbn) && (
                  <p>
                    {[
                      candidate.author,
                      candidate.publisher,
                      candidate.isbn && `ISBN ${candidate.isbn}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                <p>
                  {candidate.matchType === 'LIBRARY_ID'
                    ? `도서관 자료번호 일치 · ${row.libraryBookId}`
                    : `도서관 자료번호 · 서평 ${row.libraryBookId} / 독서일지 ${candidate.libraryBookId}`}
                </p>
                {normalizeForCompare(row.memberName) !== normalizeForCompare(candidate.name) && (
                  <p>
                    작성자 이름 · 서평 {row.memberName} / 독서일지 {candidate.name}
                  </p>
                )}
                <ApprovedBookLogs
                  key={candidate.participantBookId}
                  bookId={candidate.participantBookId}
                  approvedPages={candidate.approvedPages}
                  counts={candidate}
                  distanceToAdd={candidate.distanceToCreditMeter}
                />
              </div>
            )}
          </section>
        )}

        {row.verification && (
          <section className="admin-review-detail__section" aria-labelledby="reviewAppliedTitle">
            <h3 id="reviewAppliedTitle">처리 기록</h3>
            {row.status === 'ALREADY_APPLIED' && (
              <ApprovedBookLogs
                key={row.verification.participantBookId}
                bookId={row.verification.participantBookId}
                counts={verifiedBook}
                approvedPages={verifiedBook?.approvedReadPages}
                verified
              />
            )}
            <p className="admin-review-detail__applied">
              {row.verification.verifiedBy} · {formatKoDateTime24(row.verification.verifiedAt)} ·{' '}
              {row.status === 'NO_CREDIT'
                ? '취소 전 반영'
                : row.verification.creditedDistanceMeter === 0
                  ? '서평만 먼저 확인'
                  : '승인 당시 반영'}{' '}
              {row.verification.creditedPages > 0 &&
                `${formatPages(row.verification.creditedPages)} · `}
              {formatMeters(row.verification.creditedDistanceMeter)}
            </p>
          </section>
        )}

        {row.rejection && (
          <ReviewNoticeRecord
            record={row.rejection}
            busy={busy}
            onCancel={
              onCancelRejection && !readOnly ? () => void onCancelRejection(row) : undefined
            }
          />
        )}

        {/* 처리하면 기록이 생기므로 작성란을 닫습니다. */}
        {rejecting && onReject && !row.rejection && (
          <ReviewRejectionForm
            key={rejecting}
            idPrefix={`reviewRow${row.id}`}
            mode={rejecting}
            previewMail={(reason, guidance) =>
              previewNoticeMail('REVIEW_REJECTION', null, {
                message: reason,
                guidance,
                reviewRowId: row.id,
              })
            }
            presets={rejecting === 'guide' ? reviewGuidanceDrafts(row, guidance?.saved) : undefined}
            templates={
              rejecting === 'guide' && guidance
                ? {
                    savedNote: (key) => {
                      const record = guidance.saved[key];
                      return record
                        ? `${record.updatedBy} · ${formatKoDateTime24(record.updatedAt)}`
                        : null;
                    },
                    onSave: (key, text) =>
                      guidance.onSave(key, toGuidanceTemplate(key, text, row, guidance.saved)),
                    onReset: guidance.onReset,
                  }
                : undefined
            }
            initialReason={
              rejecting === 'guide'
                ? suggestGuidance(row, guidance?.saved)
                : confirmable
                  ? ''
                  : suggestRejectionReason(row)
            }
            busy={busy}
            onCancel={() => setRejecting(false)}
            onSubmit={(reason, notify) =>
              onReject(
                row,
                reason,
                candidate?.participantBookId ?? row.noticeBookId ?? null,
                notify,
                rejecting === 'guide',
              )
            }
          />
        )}

        {confirmable && showNote && !rejecting && (
          <section className="admin-review-detail__section" aria-label="선택한 이유">
            <label className="admin-review-detail__memo">
              <span>도서 또는 작성자를 확인한 근거 (선택)</span>
              <textarea
                aria-label={`엑셀 ${row.sourceRow}행 검토 메모`}
                rows={2}
                maxLength={1000}
                disabled={busy || readOnly}
                placeholder="판본이나 작성자를 확인한 내용을 남길 수 있습니다."
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          </section>
        )}
      </div>

      {!confirmable && rejectable && !rejecting && !readOnly && (
        <footer className="admin-review-dialog__foot">
          <p className="admin-review-dialog__hint">
            반영할 수 없는 서평입니다. 보완 안내는 대조 결과를 그대로 두고 안내만 보내며, 미승인은
            미승인 보기로 옮깁니다.
          </p>
          {autoNext && (
            <label className="admin-review-dialog__auto">
              <input
                type="checkbox"
                checked={autoNext.checked}
                disabled={busy}
                onChange={(event) => autoNext.onChange(event.target.checked)}
              />
              안내 후 다음 대상으로 이동
            </label>
          )}
          <button
            type="button"
            className="admin-button"
            disabled={busy}
            onClick={() => setRejecting('reject')}
          >
            미승인
          </button>
          <button
            type="button"
            className="admin-button admin-button--primary"
            disabled={busy}
            onClick={() => setRejecting('guide')}
          >
            보완 안내
          </button>
        </footer>
      )}

      {confirmable && !rejecting && (
        <footer className="admin-review-dialog__foot">
          <p className="admin-review-dialog__hint" aria-live="polite">
            {hint}
          </p>
          {autoNext && (
            <label className="admin-review-dialog__auto">
              <input
                type="checkbox"
                checked={autoNext.checked}
                disabled={busy}
                onChange={(event) => autoNext.onChange(event.target.checked)}
              />
              반영 후 다음 대상으로 이동
            </label>
          )}
          {rejectable && !readOnly && (
            <>
              <button
                type="button"
                className="admin-button"
                disabled={busy}
                onClick={() => setRejecting('guide')}
              >
                보완 안내
              </button>
              <button
                type="button"
                className="admin-button"
                disabled={busy}
                onClick={() => setRejecting('reject')}
              >
                미승인
              </button>
            </>
          )}
          <button
            type="submit"
            className="admin-button admin-button--primary"
            disabled={!canSubmit}
            aria-busy={busy}
          >
            {candidate && candidate.distanceToCreditMeter > 0
              ? `서평 승인 · ${formatMeters(candidate.distanceToCreditMeter)} 반영`
              : candidate && canConfirmCandidate(candidate)
                ? '서평 먼저 승인'
                : '거리 반영'}
          </button>
        </footer>
      )}
    </form>
  );
}

export default ReviewImportDetailPanel;
