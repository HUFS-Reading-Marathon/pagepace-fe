import { useId, useRef, useState, type FormEvent } from 'react';
import { getApiErrorMessage } from '../../../api/apiClient';
import { getPrintPages, searchBooks } from '../../../api/bookApi';
import type { BookRequest, ManualLogEntry } from '../../../api/bookRequestApi';
import {
  bookIdentityKey,
  selectVolume,
  sameBook,
  type BookSearchResult,
} from '../../../types/book';
import '../bookRequests/book-request-admin.css';
import './manual-log.css';

export type ManualLogDraft = {
  studentNo?: string;
  query?: string;
  reason?: string;
};

type Props = {
  eventId: number;
  /** 대회 기간: 이 범위(오늘까지) 안의 날짜만 고를 수 있습니다. */
  startDate: string;
  endDate: string;
  today: string;
  draft: ManualLogDraft;
  onSubmit: (entry: ManualLogEntry) => Promise<BookRequest>;
  onDone: (row: BookRequest) => void;
  onClose: () => void;
};

type SearchState =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'done'; books: BookSearchResult[] }
  | { kind: 'error'; message: string };

/** 세트는 권마다 한 줄로 펼칩니다. 쪽수를 모르는 권·전자책도 관리자가 총쪽수를 적어 고를 수 있습니다. */
function choices(books: BookSearchResult[]) {
  return books.flatMap((book) =>
    book.volumes?.length ? book.volumes.map((volume) => selectVolume(book, volume)) : [book],
  );
}

const positive = (value: string) => /^\d+$/.test(value) && Number(value) > 0;

/**
 * 독서일지 직접 등록. 문의·전화로 확인한 기록(세트 권별 기록, 전자책, 접수 마감 뒤 확인된 날짜)을
 * 참가자 대신 지정한 날짜에 넣고 바로 승인합니다. 도서 확인 요청과 같은 이력으로 남아 참가자는 수정할 수 없습니다.
 */
export default function ManualLogPanel({
  eventId,
  startDate,
  endDate,
  today,
  draft,
  onSubmit,
  onDone,
  onClose,
}: Props) {
  const id = useId();
  const maxDate = endDate < today ? endDate : today;
  const [studentNo, setStudentNo] = useState(draft.studentNo ?? '');
  const [readingDate, setReadingDate] = useState(maxDate);
  const [query, setQuery] = useState(draft.query ?? '');
  const [search, setSearch] = useState<SearchState>({ kind: 'idle' });
  const [selected, setSelected] = useState<BookSearchResult | null>(null);
  const [total, setTotal] = useState('');
  const [readPages, setReadPages] = useState('');
  const [reason, setReason] = useState(draft.reason ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const searching = useRef(false);

  const runSearch = async (event: FormEvent) => {
    event.preventDefault();
    const keyword = query.trim();
    if (!keyword || searching.current || saving) return;
    searching.current = true;
    setSearch({ kind: 'searching' });
    setSelected(null);
    try {
      setSearch({ kind: 'done', books: choices(await searchBooks(keyword)) });
    } catch (failure) {
      setSearch({
        kind: 'error',
        message: getApiErrorMessage(failure, '소장 서지를 검색하지 못했습니다.'),
      });
    } finally {
      searching.current = false;
    }
  };

  const choose = (book: BookSearchResult) => {
    setSelected(book);
    setTotal(book.pageCount ? String(book.pageCount) : '');
    // 쪽수 없는 권·전자책은 같은 ISBN 종이책의 쪽수를 찾아 채웁니다(못 찾으면 직접 입력).
    if (!book.pageCount && book.isbn)
      getPrintPages(book.isbn)
        .then((pages) => {
          if (pages) setTotal((current) => current || String(pages));
        })
        .catch(() => undefined);
  };

  const pagesTooMany = positive(total) && positive(readPages) && Number(readPages) > Number(total);
  const ready =
    !!studentNo.trim() &&
    !!readingDate &&
    !!selected &&
    positive(total) &&
    positive(readPages) &&
    Number(readPages) <= 400 &&
    !pagesTooMany &&
    !!reason.trim() &&
    !saving;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || !selected) return;
    if (
      !window.confirm(
        `${studentNo.trim()} 참가자의 ${readingDate} 독서일지(${selected.title}, ${readPages}쪽)를 등록하고 바로 승인할까요?`,
      )
    )
      return;
    setSaving(true);
    setError('');
    try {
      const row = await onSubmit({
        eventId,
        studentNo: studentNo.trim(),
        readingDate,
        readPages: Number(readPages),
        reason: reason.trim(),
        libraryBookId: selected.libraryBookId,
        bookTitle: selected.title,
        totalBookPages: Number(total),
        author: selected.author,
        publisher: selected.publisher,
        isbn: selected.isbn,
        callNo: selected.callNo,
        coverImageUrl: selected.thumbnailUrl,
        volume: selected.volume ?? null,
        ebook: !!selected.ebook,
      });
      onDone(row);
    } catch (failure) {
      setError(getApiErrorMessage(failure, '독서일지를 등록하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  const isSearching = search.kind === 'searching';

  return (
    <section className="manual-log" aria-labelledby={`${id}-title`}>
      <header className="manual-log__head">
        <div>
          <h2 id={`${id}-title`}>독서일지 직접 등록</h2>
          <p>
            문의로 확인한 기록을 참가자 대신 지정한 날짜에 넣습니다. 등록과 동시에 승인되며,
            참가자는 수정·삭제할 수 없습니다.
          </p>
        </div>
        <button type="button" className="admin-button" onClick={onClose} disabled={saving}>
          닫기
        </button>
      </header>

      <div className="book-request-process manual-log__body">
        <div className="manual-log__grid">
          <label>
            <span>참가자 학번</span>
            <input
              value={studentNo}
              onChange={(e) => setStudentNo(e.target.value)}
              placeholder="예: 202401234"
              disabled={saving}
              autoComplete="off"
            />
          </label>
          <label>
            <span>독서일자</span>
            <input
              type="date"
              value={readingDate}
              min={startDate}
              max={maxDate}
              onChange={(e) => setReadingDate(e.target.value)}
              disabled={saving}
            />
          </label>
        </div>

        <section className="book-request-process__block" aria-labelledby={`${id}-catalog`}>
          <h3 id={`${id}-catalog`}>도서</h3>
          <form className="book-request-process__search" onSubmit={runSearch}>
            <label className="sr-only" htmlFor={`${id}-query`}>
              소장 도서명 또는 ISBN
            </label>
            <input
              id={`${id}-query`}
              type="search"
              placeholder="소장 도서명 또는 ISBN (세트는 권별로, 전자책도 검색됩니다)"
              value={query}
              disabled={saving}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              type="submit"
              className="admin-button"
              disabled={saving || isSearching || !query.trim()}
            >
              {isSearching ? '검색 중…' : '소장 서지 검색'}
            </button>
          </form>
          <div aria-live="polite">
            {search.kind === 'error' && (
              <p className="book-request-process__message" data-tone="error" role="alert">
                {search.message}
              </p>
            )}
            {search.kind === 'done' && !search.books.length && (
              <p className="book-request-process__message" role="status">
                일치하는 소장 자료가 없습니다.
              </p>
            )}
          </div>
          {search.kind === 'done' && search.books.length > 0 && (
            <fieldset className="book-request-process__results" disabled={saving}>
              <legend>
                기록할 도서 <small>{search.books.length.toLocaleString()}건</small>
              </legend>
              {search.books.map((book) => (
                <label
                  key={bookIdentityKey(book)}
                  data-selected={sameBook(selected, book) || undefined}
                >
                  <input
                    type="radio"
                    name={`${id}-book`}
                    checked={sameBook(selected, book)}
                    onChange={() => choose(book)}
                  />
                  <span>
                    <strong>{book.title}</strong>
                    <span>
                      {[book.ebook && '전자책', book.author, book.publisher]
                        .filter(Boolean)
                        .join(' · ') || '서지 정보 없음'}
                    </span>
                  </span>
                  <span className="book-request-process__meta">
                    {book.pageCount
                      ? `${book.pageCount.toLocaleString('ko-KR')}쪽`
                      : '쪽수 직접 입력'}
                    {book.callNo && <small>{book.callNo}</small>}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
        </section>

        <form onSubmit={submit}>
          <div className="manual-log__grid">
            <label>
              <span>책 전체 쪽수</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                disabled={saving || !selected}
                placeholder={selected ? '확인한 총쪽수' : '도서 선택 후 입력'}
              />
            </label>
            <label>
              <span>읽은 쪽수</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={400}
                value={readPages}
                onChange={(e) => setReadPages(e.target.value)}
                disabled={saving || !selected}
                aria-invalid={pagesTooMany || undefined}
                placeholder="하루 최대 400쪽"
              />
            </label>
          </div>
          {pagesTooMany && (
            <p className="book-request-process__hint" data-tone="error">
              읽은 쪽수가 책 전체 쪽수보다 많습니다.
            </p>
          )}
          <label className="manual-log__reason">
            <span>등록 사유 (처리 이력에 남습니다)</span>
            <textarea
              rows={2}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={saving}
              placeholder="예: 문의 #12 확인, 듄 세트 v.2 12월 3일 기록"
            />
          </label>
          {error && (
            <p className="book-request-process__message" data-tone="error" role="alert">
              {error}
            </p>
          )}
          <div className="book-request-process__actions">
            <span className="book-request-process__hint">
              대회 기간 {startDate} ~ {maxDate} 안의 날짜만 등록할 수 있습니다.
            </span>
            <button type="submit" className="admin-button admin-button--primary" disabled={!ready}>
              {saving ? '등록 중…' : '등록하고 승인'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
