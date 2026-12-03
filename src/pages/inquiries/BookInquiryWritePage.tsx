import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { isAdminRole, useAuth } from '../../auth';
import { getApiErrorMessage } from '../../api/apiClient';
import { postQuestion } from '../../api/inquiryApi';
import UserPageHeader from '../../components/layout/UserPageHeader';
import BookSearchField from '../../components/logs/BookSearchField';
import { LEAVE_MESSAGE, useLeaveGuard } from '../../hooks/useLeaveGuard';
import type { BookSearchResult } from '../../types/book';
import {
  bookInquiryErrors,
  bookInquiryMetadata,
  readBookInquiryPrefill,
  type BookInquiryForm,
} from './bookInquiryState';
import '../main/MainPage.css';
import '../logs/logs.css';
import './user-inquiries.css';

const listPath = '/inquiries?view=books';
const fields = [
  ['title', '도서명', 500],
  ['author', '저자', 255],
  ['publisher', '출판사', 255],
  ['detailUrl', '도서관 상세 URL', 2048],
] as const;

export default function BookInquiryWritePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [initial] = useState(() => readBookInquiryPrefill(params));
  const [form, setForm] = useState<BookInquiryForm>({
    title: initial.title,
    author: initial.author,
    publisher: initial.publisher,
    detailUrl: initial.detailUrl,
    note: '',
  });
  const [query, setQuery] = useState(initial.isbn);
  const [selected, setSelected] = useState<BookSearchResult | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const dirty = fields.some(([key]) => form[key] !== initial[key]) || !!form.note;
  useLeaveGuard(dirty && !busy, LEAVE_MESSAGE);
  const errors = bookInquiryErrors(form);

  function select(book: BookSearchResult) {
    const data = bookInquiryMetadata(book);
    setSelected(book);
    setQuery(book.title);
    setForm((current) => ({
      ...current,
      title: data.title,
      author: data.author,
      publisher: data.publisher,
      detailUrl: data.detailUrl,
    }));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    const invalid = Object.keys(errors)[0];
    if (invalid) {
      setShowErrors(true);
      document.getElementById('book-inquiry-' + invalid)?.focus();
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    const book = {
      title: form.title.trim(),
      author: form.author.trim() || null,
      publisher: form.publisher.trim() || null,
      detailUrl: form.detailUrl.trim() || null,
    };
    try {
      await postQuestion(
        ('[도서 문의] ' + book.title).slice(0, 160),
        form.note.trim() || '독서일지에 등록할 수 있는 도서인지 확인 부탁드립니다.',
        false,
        book,
      );
      navigate(listPath, {
        replace: true,
        state: { notice: '도서 문의를 접수했습니다. 이곳에서 답변을 확인할 수 있습니다.' },
      });
    } catch (err) {
      setError(getApiErrorMessage(err, '도서 문의를 접수하지 못했습니다. 다시 시도해 주세요.'));
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <main id="main" className="wrap user-page inquiry-write book-inquiry-write">
      <UserPageHeader title="도서 문의 작성" />
      {user && isAdminRole(user.role) ? (
        <Link to="/admin/inquiries?view=books">도서 문의 관리로 이동</Link>
      ) : (
        <form className="inquiry-write__form" onSubmit={submit} noValidate>
          <p className="book-inquiry-write__intro">
            독서일지에 등록하기 어려운 책을 알려 주세요. 담당자가 확인 후 비공개로 답변합니다.
          </p>
          <details
            className="book-inquiry-lookup"
            open={initial.isbn && !initial.title ? true : undefined}
          >
            <summary>도서관 검색에서 불러오기</summary>
            <BookSearchField
              query={query}
              selectedBook={selected}
              inquiryLookup
              onQueryChange={(value) => {
                setQuery(value);
                setSelected(null);
              }}
              onSelect={select}
            />
          </details>
          <div className="book-inquiry-write__book-fields">
            {fields.map(([key, label, max]) => (
              <div
                className={
                  key === 'detailUrl'
                    ? 'inquiry-write__field book-inquiry-write__url'
                    : 'inquiry-write__field'
                }
                key={key}
              >
                <label htmlFor={'book-inquiry-' + key}>
                  {label}
                  {key === 'detailUrl' ? ' (선택)' : ' (필수)'}
                </label>
                <input
                  id={'book-inquiry-' + key}
                  required={key !== 'detailUrl'}
                  type={key === 'detailUrl' ? 'url' : 'text'}
                  maxLength={max}
                  placeholder={
                    key === 'detailUrl' ? '도서관에서 복사한 상세 페이지 주소' : undefined
                  }
                  value={form[key]}
                  disabled={busy}
                  aria-invalid={showErrors && !!errors[key]}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, [key]: event.target.value }))
                  }
                />
                {showErrors && errors[key] && (
                  <p className="book-inquiry-write__field-error">{errors[key]}</p>
                )}
              </div>
            ))}
          </div>
          <div className="inquiry-write__field">
            <label htmlFor="book-inquiry-note">문의 내용 (선택)</label>
            <textarea
              id="book-inquiry-note"
              maxLength={4000}
              rows={3}
              disabled={busy}
              value={form.note}
              onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
            />
          </div>
          {error && (
            <p className="inquiry-write__error" role="alert">
              {error}
            </p>
          )}
          <div className="inquiry-write__actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => {
                if (!dirty || window.confirm(LEAVE_MESSAGE)) navigate(listPath);
              }}
            >
              취소
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? '접수 중…' : '도서 문의 접수'}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
