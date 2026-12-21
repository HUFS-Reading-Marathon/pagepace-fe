import { useEffect, useRef, useState } from 'react';
import type { ReadingLogBookDecision } from '../../../api/adminReadingLogApi';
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
import './reading-log-review.css';

const LIBRARY_CATALOG = 'https://lib.hufs.ac.kr/global/search/i-discovery';

function catalogLink(id: number | null | undefined, keyword: string) {
  if (id) return LIBRARY_CATALOG + '/' + id;
  return keyword
    ? LIBRARY_CATALOG + '?' + new URLSearchParams({ ALL: 'k|a|' + keyword, offset: '0' })
    : null;
}

/** 책 한 권의 인정 쪽수 입력(문자열로 두어 지우는 중에도 입력이 튀지 않게 합니다). */
type Decision = { pages: string; note: string };

function initialDecision(book: AdminReadingLogBookResponse): Decision {
  const suggested = book.suggestedApprovedPages ?? book.submittedReadPages;
  if (suggested === book.submittedReadPages) return { pages: String(suggested), note: '' };
  return {
    pages: String(suggested),
    note:
      suggested === 0
        ? `책 전체 ${book.totalBookPages.toLocaleString('ko-KR')}쪽을 이미 모두 승인받아 이번 기록은 인정하지 않습니다.`
        : `책 전체 ${book.totalBookPages.toLocaleString('ko-KR')}쪽 중 이미 승인된 ${book.existingApprovedReadPages.toLocaleString('ko-KR')}쪽을 뺀 ${suggested.toLocaleString('ko-KR')}쪽만 인정합니다.`,
  };
}

function decidedPages(decision: Decision) {
  return /^\d+$/.test(decision.pages.trim()) ? Number(decision.pages.trim()) : NaN;
}

/** 입력이 잘못됐으면 이유를, 괜찮으면 빈 문자열을 돌려줍니다. */
function decisionError(book: AdminReadingLogBookResponse, decision: Decision) {
  const pages = decidedPages(decision);
  if (Number.isNaN(pages)) return '인정 쪽수를 숫자로 입력해 주세요.';
  if (pages > book.submittedReadPages)
    return `제출한 ${book.submittedReadPages.toLocaleString('ko-KR')}쪽보다 많이 인정할 수 없습니다.`;
  if (book.existingApprovedReadPages + pages > book.totalBookPages)
    return `기존 승인 ${book.existingApprovedReadPages.toLocaleString('ko-KR')}쪽과 합쳐 책 전체 쪽수를 넘습니다.`;
  if (pages !== book.submittedReadPages && !decision.note.trim())
    return '참가자에게 보일 조정 사유를 입력해 주세요.';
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
  const pages = decidedPages(decision);
  const changed = pages !== book.submittedReadPages;
  const error = decisionError(book, decision);
  const id = 'log-decision-' + book.readingLogBookId;
  return (
    <div
      className={'log-review__decision' + (pages === 0 ? ' log-review__decision--excluded' : '')}
    >
      <label htmlFor={id}>인정 쪽수</label>
      <input
        id={id}
        className="log-review__decision-pages"
        inputMode="numeric"
        value={decision.pages}
        disabled={disabled}
        aria-invalid={!!error && !(changed && !decision.note.trim())}
        onChange={(event) =>
          onChange({ ...decision, pages: event.target.value.replace(/[^0-9]/g, '') })
        }
      />
      <span>쪽</span>
      <div className="log-review__decision-actions">
        <button
          type="button"
          className="admin-button"
          disabled={disabled || !changed}
          onClick={() => onChange({ pages: String(book.submittedReadPages), note: '' })}
        >
          제출대로
        </button>
        <button
          type="button"
          className="admin-button log-review__exclude"
          disabled={disabled || pages === 0}
          onClick={() => onChange({ pages: '0', note: decision.note })}
        >
          이 책만 반려
        </button>
      </div>
      {changed && !Number.isNaN(pages) && (
        <input
          className="log-review__decision-note"
          value={decision.note}
          maxLength={500}
          disabled={disabled}
          placeholder={pages === 0 ? '이 책을 반려하는 사유' : '쪽수를 조정한 사유'}
          aria-label={(book.bookTitle || '도서') + (pages === 0 ? ' 반려 사유' : ' 쪽수 조정 사유')}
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
      {pending && (book.pageExceeded || book.warningMessage) && (
        <p className="log-review__warning">
          {book.warningMessage || '이번 기록을 더하면 책 전체 쪽수를 초과합니다.'}
          {book.pageExceeded && ' 인정 쪽수를 남은 쪽수로 맞춰 두었습니다.'}
        </p>
      )}
      {adjusted && (
        <p className="log-review__adjusted">
          {book.submittedReadPages === 0 ? '이 책만 반려' : '쪽수 조정'} ·{' '}
          {book.adminPageNote || '사유 없음'}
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
  onApprove: (decisions: ReadingLogBookDecision[], notify: boolean) => Promise<boolean>;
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
  const decisionOf = (book: AdminReadingLogBookResponse) =>
    decisions[book.readingLogBookId] ?? initialDecision(book);
  const changes = log.books.filter(
    (book) => decidedPages(decisionOf(book)) !== book.submittedReadPages,
  );
  const invalid = log.books.some((book) => !!decisionError(book, decisionOf(book)));
  const allExcluded =
    log.books.length > 0 && log.books.every((book) => decidedPages(decisionOf(book)) === 0);
  const canApprove = log.books.length > 0 && !invalid && !allExcluded;
  const adjustedBooks = log.books.some((book) => book.originalReadPages != null);
  const approvedTotal = log.books.reduce(
    (sum, book) => sum + (decidedPages(decisionOf(book)) || 0),
    0,
  );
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
          <div className="log-review__actions">
            {changes.length > 0 && (
              <p className="log-review__summary">
                {allExcluded
                  ? '모든 책을 인정하지 않으려면 일지를 반려해 주세요.'
                  : `${changes.length}권 조정 · 이번 일지 ${approvedTotal.toLocaleString('ko-KR')}쪽 인정`}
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
                조정 안내 메일 보내기
              </label>
            )}
            <button
              type="button"
              ref={rejectButton}
              className="admin-button admin-button--danger"
              onClick={() => setRejecting(true)}
              disabled={disabled}
            >
              반려
            </button>
            <button
              type="button"
              className="admin-button admin-button--primary"
              onClick={() =>
                void onApprove(
                  changes.map((book) => ({
                    readingLogBookId: book.readingLogBookId,
                    approvedPages: decidedPages(decisionOf(book)),
                    note: decisionOf(book).note.trim(),
                  })),
                  notifyAdjustment,
                )
              }
              disabled={disabled || !canApprove}
            >
              {changes.length > 0 ? '조정해 승인' : '승인'}
            </button>
          </div>
        ))}
    </section>
  );
}
