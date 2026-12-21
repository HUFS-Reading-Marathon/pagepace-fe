import { useEffect, useRef, useState } from 'react';
import { getApiErrorMessage } from '../../../api/apiClient';
import {
  previewAdjustmentMail,
  type ReadingLogBookDecision,
} from '../../../api/adminReadingLogApi';
import { getBookThumbnail, lookupReviewBook } from '../../../api/bookApi';
import type {
  AdminReadingLogBookResponse,
  AdminReadingLogResponse,
} from '../../../types/adminReadingLogApi';
import type { BookSearchResult } from '../../../types/book';
import { formatKoDateTime24 } from '../../../utils/date';
import BookCover from '../../logs/BookCover';
import ReadingLogRejectForm from './ReadingLogRejectForm';
import NoticeMailLine from '../mail/NoticeMailLine';
import NoticeMailPreviewDialog, { type NoticeMailPreview } from '../mail/NoticeMailPreviewDialog';
import './reading-log-review.css';

const LIBRARY_CATALOG = 'https://lib.hufs.ac.kr/global/search/i-discovery';

function catalogLink(id: number | null | undefined, keyword: string) {
  if (id) return LIBRARY_CATALOG + '/' + id;
  return keyword
    ? LIBRARY_CATALOG + '?' + new URLSearchParams({ ALL: 'k|a|' + keyword, offset: '0' })
    : null;
}

/** 책 한 권의 처리: 승인(제출 쪽수 그대로), 쪽수 조정, 반려(0쪽). 쪽수는 문자열로 두어 지우는 중에도 입력이 튀지 않게 합니다. */
type DecisionMode = 'approve' | 'adjust' | 'reject';
type Decision = { mode: DecisionMode; pages: string; note: string };

const DECISION_MODES: { mode: DecisionMode; label: string }[] = [
  { mode: 'approve', label: '승인' },
  { mode: 'adjust', label: '쪽수 조정' },
  { mode: 'reject', label: '반려' },
];

const DEFAULT_ADJUSTMENT_MESSAGE =
  '책의 전체 쪽수를 넘는 기록은 남은 쪽수만큼만 인정됩니다. 궁금한 점은 독서마라톤 웹의 문의 게시판에 남겨 주세요.';

function initialDecision(book: AdminReadingLogBookResponse): Decision {
  const suggested = book.suggestedApprovedPages ?? book.submittedReadPages;
  if (suggested === book.submittedReadPages)
    return { mode: 'approve', pages: String(suggested), note: '' };
  if (suggested === 0) return { mode: 'reject', pages: '0', note: '' };
  return { mode: 'adjust', pages: String(suggested), note: '' };
}

function decidedPages(book: AdminReadingLogBookResponse, decision: Decision) {
  if (decision.mode === 'approve') return book.submittedReadPages;
  if (decision.mode === 'reject') return 0;
  return /^\d+$/.test(decision.pages.trim()) ? Number(decision.pages.trim()) : NaN;
}

/** 입력이 잘못됐으면 이유를, 괜찮으면 빈 문자열을 돌려줍니다. */
function decisionError(book: AdminReadingLogBookResponse, decision: Decision) {
  const pages = decidedPages(book, decision);
  if (Number.isNaN(pages)) return '인정할 쪽수를 숫자로 입력해 주세요.';
  if (pages > book.submittedReadPages)
    return `제출한 ${book.submittedReadPages.toLocaleString('ko-KR')}쪽보다 많이 인정할 수 없습니다.`;
  const most = Math.max(0, book.totalBookPages - book.existingApprovedReadPages);
  if (pages > most)
    return `전체 쪽수 초과 · 최대 ${most.toLocaleString('ko-KR')}쪽까지 인정할 수 있습니다.`;
  return '';
}

function BookDecisionField({
  book,
  decision,
  disabled,
  onChange,
}: {
  book: AdminReadingLogBookResponse;
  decision: Decision;
  disabled: boolean;
  onChange: (decision: Decision) => void;
}) {
  const error = decisionError(book, decision);
  const choose = (mode: DecisionMode) =>
    onChange({
      ...decision,
      mode,
      pages:
        mode === 'adjust'
          ? String(book.suggestedApprovedPages ?? book.submittedReadPages)
          : decision.pages,
    });
  return (
    <div className={'log-review__decision log-review__decision--' + decision.mode}>
      <div className="log-review__decision-modes" role="radiogroup" aria-label="이 책의 처리">
        {DECISION_MODES.map(({ mode, label }) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={decision.mode === mode}
            className={decision.mode === mode ? 'is-selected' : undefined}
            disabled={disabled}
            onClick={() => choose(mode)}
          >
            {label}
          </button>
        ))}
      </div>
      {decision.mode === 'adjust' && (
        <span className="log-review__decision-pages">
          <input
            inputMode="numeric"
            value={decision.pages}
            disabled={disabled}
            aria-label={(book.bookTitle || '도서') + ' 인정 쪽수'}
            aria-invalid={!!error}
            onChange={(event) =>
              onChange({ ...decision, pages: event.target.value.replace(/[^0-9]/g, '') })
            }
          />
          쪽 인정 / 제출 {book.submittedReadPages.toLocaleString('ko-KR')}쪽
        </span>
      )}
      {decision.mode !== 'approve' && (
        <input
          className="log-review__decision-note"
          value={decision.note}
          maxLength={500}
          disabled={disabled}
          placeholder="사유 (선택 · 참가자에게 보임)"
          aria-label={(book.bookTitle || '도서') + ' 처리 사유'}
          onChange={(event) => onChange({ ...decision, note: event.target.value })}
        />
      )}
      {error && (
        <p className="log-review__decision-error" role="status">
          {error}
        </p>
      )}
    </div>
  );
}

type LookupResult =
  { status: 'matched'; book: BookSearchResult } | { status: 'missing' | 'failed' };

function SubmittedBook({
  book,
  pending,
  bookNumber,
  decision,
}: {
  book: AdminReadingLogBookResponse;
  pending: boolean;
  bookNumber?: number;
  decision?: React.ReactNode;
}) {
  const adjusted = book.originalReadPages != null;
  const { libraryBookId, isbn, bookTitle } = book;
  const [result, setResult] = useState<LookupResult | null>(null);
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  const [isbnCover, setIsbnCover] = useState<string | null>(null);
  const storedCover = book.coverImageUrl?.trim();
  const missingBibliography =
    !libraryBookId ||
    [bookTitle, book.callNo, isbn, book.author, book.publisher].some((value) => !value?.trim());
  const needsLookup =
    !!(libraryBookId || isbn?.trim()) &&
    (missingBibliography || !storedCover || failedCovers.includes(storedCover));

  useEffect(() => {
    if (!needsLookup) return;
    const request = new AbortController();
    lookupReviewBook({ libraryBookId, isbn, bookTitle }, request.signal)
      .then((match) => {
        if (!request.signal.aborted)
          setResult(match ? { status: 'matched', book: match } : { status: 'missing' });
      })
      .catch(() => {
        if (!request.signal.aborted) setResult({ status: 'failed' });
      });
    return () => request.abort();
  }, [needsLookup, libraryBookId, isbn, bookTitle]);

  const catalog = needsLookup && result?.status === 'matched' ? result.book : null;
  const title = bookTitle?.trim() || catalog?.title?.trim();
  const identifier = isbn?.trim() || catalog?.isbn?.trim();
  const catalogId = libraryBookId || catalog?.libraryBookId;
  const href = catalogLink(catalogId, identifier || title || '');
  const author = book.author?.trim() || catalog?.author?.trim();
  const publisher = book.publisher?.trim() || catalog?.publisher?.trim();
  const cover = [storedCover, catalog?.thumbnailUrl, isbnCover].find(
    (url) => url && !failedCovers.includes(url),
  );
  const thumbnailIsbn = !cover && !isbnCover && (!needsLookup || result) ? identifier : null;
  useEffect(() => {
    if (!thumbnailIsbn) return;
    const request = new AbortController();
    getBookThumbnail(thumbnailIsbn, request.signal)
      .then((url) => {
        if (!request.signal.aborted && url) setIsbnCover(url);
      })
      .catch(() => {
        /* The cover is optional; the submitted record remains reviewable. */
      });
    return () => request.abort();
  }, [thumbnailIsbn]);
  return (
    <li className="log-review__book">
      <div className="log-review__cover">
        <BookCover
          book={{ thumbnailUrl: cover || null }}
          placeholder="표지 없음"
          onError={() => {
            if (cover)
              setFailedCovers((current) =>
                current.includes(cover) ? current : [...current, cover],
              );
          }}
        />
      </div>
      <div className="log-review__book-info">
        <div className="log-review__book-heading">
          {bookNumber && <span className="log-review__book-number">책 {bookNumber}</span>}
          <h3>{title || '제목 미확인'}</h3>
          {book.volume && <span className="log-review__volume">{book.volume}</span>}
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="log-review__catalog"
              aria-label={(title || '도서') + ' 도서관 조회 (새 창)'}
            >
              도서관 조회 <span aria-hidden="true">↗</span>
            </a>
          )}
        </div>
        <p className="log-review__byline">
          <span className="sr-only">저자 </span>
          {author || '저자 미확인'}
          <span className="log-review__dot" aria-hidden="true">
            {' '}
            ·{' '}
          </span>
          <span className="sr-only">출판사 </span>
          {publisher || '출판사 미확인'}
        </p>
        <dl className="log-review__bibliography">
          <div>
            <dt>청구기호</dt>
            <dd>{book.callNo?.trim() || catalog?.callNo?.trim() || '미확인'}</dd>
          </div>
          <div>
            <dt>ISBN</dt>
            <dd>{identifier || '미확인'}</dd>
          </div>
          <div>
            <dt>서지번호</dt>
            <dd>{catalogId || '미확인'}</dd>
          </div>
        </dl>
        {missingBibliography && needsLookup && result?.status !== 'matched' && (
          <p className="log-review__lookup" role="status">
            {!result
              ? '도서관 서지정보 조회 중…'
              : result.status === 'failed'
                ? '도서관 서지정보를 불러오지 못했습니다.'
                : '일치하는 도서관 서지정보가 없습니다.'}
          </p>
        )}
      </div>
      <dl className="log-review__pages" aria-label="독서 쪽수">
        <div className="log-review__submitted">
          <dt>{adjusted ? '인정' : '이번 제출'}</dt>
          <dd>
            <strong>{book.submittedReadPages.toLocaleString('ko-KR')}</strong>쪽
          </dd>
        </div>
        {adjusted && (
          <div>
            <dt>참가자 제출</dt>
            <dd>{book.originalReadPages!.toLocaleString('ko-KR')}쪽</dd>
          </div>
        )}
        <div>
          <dt>{pending ? '기존 승인' : '다른 일지 승인'}</dt>
          <dd>{book.existingApprovedReadPages.toLocaleString('ko-KR')}쪽</dd>
        </div>
        <div>
          <dt>책 전체</dt>
          <dd>
            {book.totalBookPages.toLocaleString('ko-KR')}쪽
            {(book.ebook || book.readerPages) && (
              <small className="log-review__self-reported">
                {' '}
                {[book.ebook && '전자책', book.readerPages && '참가자 입력']
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
          </dd>
        </div>
        {book.reviewVerified !== undefined && (
          <div>
            <dt>서평 확인</dt>
            <dd>{book.reviewVerified ? '확인' : '미확인'}</dd>
          </div>
        )}
      </dl>
      {pending && book.pageExceeded && (
        <p className="log-review__warning">
          쪽수 초과 · 승인 후 누적 {book.expectedApprovedReadPages.toLocaleString('ko-KR')}쪽 / 전체{' '}
          {book.totalBookPages.toLocaleString('ko-KR')}쪽
        </p>
      )}
      {pending && !book.pageExceeded && book.warningMessage && (
        <p className="log-review__warning">{book.warningMessage}</p>
      )}
      {adjusted && (
        <p className="log-review__adjusted">
          {book.submittedReadPages === 0 ? '반려' : '쪽수 조정'}
          {book.adminPageNote ? ` · ${book.adminPageNote}` : ''}
        </p>
      )}
      {decision}
    </li>
  );
}

export default function ReadingLogReviewPanel({
  log,
  disabled,
  actionError,
  readOnly = false,
  onApprove,
  onReject,
  onRejectDraftChange,
}: {
  log: AdminReadingLogResponse;
  disabled: boolean;
  actionError?: string;
  readOnly?: boolean;
  onApprove: (
    decisions: ReadingLogBookDecision[],
    notify: boolean,
    message: string,
  ) => Promise<boolean>;
  onReject: (reason: string, notify: boolean) => Promise<boolean>;
  onRejectDraftChange?: (dirty: boolean) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const rejectButton = useRef<HTMLButtonElement>(null);
  const pending = log.status === 'SUBMITTED';
  const [decisions, setDecisions] = useState<Record<number, Decision>>(() =>
    Object.fromEntries(log.books.map((book) => [book.readingLogBookId, initialDecision(book)])),
  );
  const [notifyAdjustment, setNotifyAdjustment] = useState(true);
  const [mailMessage, setMailMessage] = useState(DEFAULT_ADJUSTMENT_MESSAGE);
  const [mailPreview, setMailPreview] = useState<{
    preview: NoticeMailPreview | null;
    error: string;
  } | null>(null);
  const decisionOf = (book: AdminReadingLogBookResponse) =>
    decisions[book.readingLogBookId] ?? initialDecision(book);
  const pagesOf = (book: AdminReadingLogBookResponse) => decidedPages(book, decisionOf(book));
  const changes = log.books.filter((book) => pagesOf(book) !== book.submittedReadPages);
  const invalid = log.books.some((book) => !!decisionError(book, decisionOf(book)));
  const allExcluded = log.books.length > 0 && log.books.every((book) => pagesOf(book) === 0);
  const canApprove = log.books.length > 0 && !invalid && !allExcluded;
  const adjustedBooks = log.books.some((book) => book.originalReadPages != null);
  const approvedTotal = log.books.reduce((sum, book) => sum + (pagesOf(book) || 0), 0);
  const rejectedCount = log.books.filter((book) => pagesOf(book) === 0).length;
  const bookDecisions = (): ReadingLogBookDecision[] =>
    changes.map((book) => ({
      readingLogBookId: book.readingLogBookId,
      approvedPages: pagesOf(book),
      note: decisionOf(book).note.trim(),
    }));
  const openMailPreview = () => {
    setMailPreview({ preview: null, error: '' });
    previewAdjustmentMail(log.readingLogId, bookDecisions(), mailMessage.trim())
      .then((preview) => setMailPreview({ preview, error: '' }))
      .catch((e) =>
        setMailPreview({
          preview: null,
          error: getApiErrorMessage(e, '미리보기를 만들지 못했습니다.'),
        }),
      );
  };
  const hasDetails = !!log.memo?.trim() || (!pending && !!(log.reviewedAt || log.adminComment));
  return (
    <section className="log-review" aria-label={log.userName + ' 님의 독서일지'}>
      <ul className="log-review__books" aria-label="기록한 도서">
        {log.books.map((book, index) => (
          <SubmittedBook
            key={JSON.stringify([
              book.readingLogBookId,
              book.libraryBookId,
              book.isbn,
              book.bookTitle,
            ])}
            book={book}
            pending={pending}
            bookNumber={log.books.length > 1 ? index + 1 : undefined}
            decision={
              pending && !readOnly ? (
                <BookDecisionField
                  book={book}
                  decision={decisionOf(book)}
                  disabled={disabled || rejecting}
                  onChange={(next) =>
                    setDecisions((current) => ({ ...current, [book.readingLogBookId]: next }))
                  }
                />
              ) : undefined
            }
          />
        ))}
      </ul>
      {!log.books.length && <p className="log-review__message">등록된 도서가 없습니다.</p>}
      {hasDetails && (
        <dl className="log-review__details">
          {log.memo?.trim() && (
            <div>
              <dt>일지 메모</dt>
              <dd>{log.memo}</dd>
            </div>
          )}
          {!pending && log.reviewedAt && (
            <div>
              <dt>{log.status === 'APPROVED' ? '승인 일시' : '반려 일시'}</dt>
              <dd>
                <time dateTime={log.reviewedAt}>{formatKoDateTime24(log.reviewedAt)}</time>
              </dd>
            </div>
          )}
          {!pending && log.adminComment && (
            <div>
              <dt>{log.status === 'REJECTED' ? '반려 사유' : '처리 의견'}</dt>
              <dd>{log.adminComment}</dd>
            </div>
          )}
        </dl>
      )}
      {log.status === 'REJECTED' && (
        <NoticeMailLine kind="READING_LOG_REJECTION" targetId={log.readingLogId} />
      )}
      {log.status === 'APPROVED' && adjustedBooks && (
        <NoticeMailLine kind="READING_LOG_ADJUSTMENT" targetId={log.readingLogId} />
      )}
      {actionError && (
        <p className="log-review__error" role="alert">
          {actionError}
        </p>
      )}
      {pending && readOnly && <p className="log-review__message">결과가 확정된 행사입니다.</p>}
      {pending &&
        !readOnly &&
        (rejecting ? (
          <ReadingLogRejectForm
            recommendedReasons={log.recommendedRejectReasons ?? []}
            isProcessing={disabled}
            onSubmit={onReject}
            onSuccess={() => setRejecting(false)}
            onDirtyChange={onRejectDraftChange}
            onBack={() => {
              setRejecting(false);
              requestAnimationFrame(() => rejectButton.current?.focus({ preventScroll: true }));
            }}
          />
        ) : (
          <>
            {changes.length > 0 && !allExcluded && notifyAdjustment && (
              <div className="log-review__mail-message">
                <span>
                  <label htmlFor={`log-mail-${log.readingLogId}`}>안내 메일 문구</label>
                  <button
                    type="button"
                    className="admin-button log-review__mail-preview"
                    disabled={disabled || invalid}
                    onClick={openMailPreview}
                  >
                    메일 미리보기
                  </button>
                </span>
                <textarea
                  id={`log-mail-${log.readingLogId}`}
                  value={mailMessage}
                  rows={2}
                  maxLength={1000}
                  disabled={disabled}
                  onChange={(event) => setMailMessage(event.target.value)}
                />
              </div>
            )}
            <div className="log-review__actions">
              {changes.length > 0 && (
                <p className="log-review__summary">
                  {allExcluded
                    ? '모든 책을 반려하려면 전체 반려를 눌러 주세요.'
                    : `${approvedTotal.toLocaleString('ko-KR')}쪽 인정 · 조정 ${changes.length - rejectedCount}권 · 반려 ${rejectedCount}권`}
                </p>
              )}
              {changes.length > 0 && !allExcluded && (
                <label className="log-review__notify">
                  <input
                    type="checkbox"
                    checked={notifyAdjustment}
                    disabled={disabled}
                    onChange={(event) => setNotifyAdjustment(event.target.checked)}
                  />
                  안내 메일 보내기
                </label>
              )}
              <button
                type="button"
                ref={rejectButton}
                className="admin-button admin-button--danger"
                onClick={() => setRejecting(true)}
                disabled={disabled}
              >
                전체 반려
              </button>
              <button
                type="button"
                className="admin-button admin-button--primary"
                onClick={() =>
                  void onApprove(bookDecisions(), notifyAdjustment, mailMessage.trim())
                }
                disabled={disabled || !canApprove}
              >
                {changes.length > 0 ? '선택대로 처리' : '승인'}
              </button>
            </div>
          </>
        ))}
      {mailPreview && (
        <NoticeMailPreviewDialog
          preview={mailPreview.preview}
          error={mailPreview.error}
          onClose={() => setMailPreview(null)}
        />
      )}
    </section>
  );
}
