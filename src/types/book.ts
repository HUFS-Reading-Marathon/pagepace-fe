/** 세트(다권본) 자료의 권별 정보. 도서관 목록에 쪽수가 없는 권은 pageCount가 null입니다. */
export type BookVolume = {
  volume: string;
  title: string | null;
  pageCount: number | null;
  isbn: string | null;
  callNo: string | null;
};

export type BookSearchResult = {
  libraryBookId: number;
  title: string;
  author: string | null;
  publisher: string | null;
  isbn: string | null;
  pageCount: number | null;
  callNo: string | null;
  libraries: string[];
  thumbnailUrl: string | null;
  /** 도서관 소장 전자책: 전체 쪽수를 참가자가 직접 입력합니다. */
  ebook?: boolean;
  /** 세트 자료의 권 목록(검색 결과). 고른 뒤에는 volume에 권이 남습니다. */
  volumes?: BookVolume[];
  volume?: string | null;
  /** 도서관 목록에 쪽수가 없어 참가자가 전체 쪽수를 직접 입력합니다(전자책, 쪽수 없는 세트의 한 권). */
  readerPages?: boolean;
};

type BookIdentity = { libraryBookId: number; volume?: string | null };

/** 같은 서지라도 세트의 권이 다르면 다른 책입니다. */
export function sameBook(a: BookIdentity | null | undefined, b: BookIdentity | null | undefined) {
  if (!a || !b) return false;
  return a.libraryBookId === b.libraryBookId && (a.volume ?? null) === (b.volume ?? null);
}

export function bookIdentityKey(book: BookIdentity) {
  return book.volume ? `${book.libraryBookId}:${book.volume}` : String(book.libraryBookId);
}

/** 세트에서 고른 권을 한 권의 책으로 만듭니다. 제목은 "세트 제목 v.2 권 제목". */
export function selectVolume(set: BookSearchResult, volume: BookVolume): BookSearchResult {
  return {
    ...set,
    title: [set.title, volume.volume, volume.title].filter(Boolean).join(' '),
    isbn: volume.isbn,
    pageCount: volume.pageCount,
    callNo: volume.callNo ?? set.callNo,
    volumes: undefined,
    volume: volume.volume,
    readerPages: !volume.pageCount,
  };
}

/** 고른 책의 쪽수를 도서관 목록에서 알 수 없으면 참가자가 입력하도록 표시합니다. */
export function withReaderPages(book: BookSearchResult): BookSearchResult {
  return book.pageCount ? book : { ...book, readerPages: true };
}
