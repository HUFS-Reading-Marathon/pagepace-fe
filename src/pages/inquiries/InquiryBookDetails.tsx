import type { InquiryBook } from '../../api/inquiryApi';
import { safeLibraryUrl } from './bookInquiryState';

export default function InquiryBookDetails({ book }: { book?: InquiryBook | null }) {
  if (!book) return null;
  const url = safeLibraryUrl(book.detailUrl);
  return (
    <dl className="inquiry-book-details">
      <div>
        <dt>도서명</dt>
        <dd>{book.title}</dd>
      </div>
      {book.author && (
        <div>
          <dt>저자</dt>
          <dd>{book.author}</dd>
        </div>
      )}
      {book.publisher && (
        <div>
          <dt>출판사</dt>
          <dd>{book.publisher}</dd>
        </div>
      )}
      {url && (
        <div>
          <dt>도서관 상세 URL</dt>
          <dd>
            <a href={url} target="_blank" rel="noopener noreferrer">
              도서관에서 열기 ↗
            </a>
          </dd>
        </div>
      )}
    </dl>
  );
}
