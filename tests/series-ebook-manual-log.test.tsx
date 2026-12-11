import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import ManualLogPanel from '../src/components/admin/readingLogs/ManualLogPanel';
import NoticeMailToggle from '../src/components/admin/mail/NoticeMailToggle';
import { readingLogInputError } from '../src/pages/logs/readingLogInput';
import { bookIdentityKey, sameBook, selectVolume, type BookSearchResult } from '../src/types/book';

const dune: BookSearchResult = {
  libraryBookId: 2562367,
  title: '듄 =(The) Dune chronicles',
  author: '프랭크 허버트',
  publisher: '황금가지',
  isbn: '9791158887544',
  pageCount: null,
  callNo: '823.914 H536dKg v.1~6',
  libraries: ['글로벌도서관'],
  thumbnailUrl: null,
  volumes: [
    {
      volume: 'v.1',
      title: '듄',
      pageCount: 940,
      isbn: '9791158887544',
      callNo: '823.914 H536dKg v.1',
    },
    {
      volume: 'v.2',
      title: '듄의 메시아',
      pageCount: 373,
      isbn: '9791158887551',
      callNo: '823.914 H536dKg v.2',
    },
  ],
};

describe('세트 권별 선택과 전자책', () => {
  it('고른 권은 제목·쪽수·ISBN·청구기호를 그 권 것으로 갖고, 같은 서지라도 권이 다르면 다른 책이다', () => {
    const first = selectVolume(dune, dune.volumes![0]);
    const second = selectVolume(dune, dune.volumes![1]);
    expect(second.title).toBe('듄 =(The) Dune chronicles v.2 듄의 메시아');
    expect(second.pageCount).toBe(373);
    expect(second.isbn).toBe('9791158887551');
    expect(second.callNo).toBe('823.914 H536dKg v.2');
    expect(second.volumes).toBeUndefined();
    expect(sameBook(first, second)).toBe(false);
    expect(sameBook(first, { libraryBookId: dune.libraryBookId, volume: 'v.1' })).toBe(true);
    expect(sameBook({ libraryBookId: 1 }, { libraryBookId: 1, volume: null })).toBe(true);
    expect(bookIdentityKey(second)).toBe('2562367:v.2');
  });

  it('전자책은 전체 쪽수를 입력해야 기록할 수 있다', () => {
    const ebook = { libraryBookId: 3990033, pageCount: null, ebook: true };
    expect(readingLogInputError([{ selectedBook: ebook, readPages: '30' }], 30, null)).toContain(
      '전자책',
    );
    expect(
      readingLogInputError(
        [{ selectedBook: { ...ebook, pageCount: 236 }, readPages: '30' }],
        30,
        null,
      ),
    ).toBe('');
  });

  it('도서관 목록에 쪽수가 없는 권도 고를 수 있고, 전체 쪽수를 입력하면 기록할 수 있다', () => {
    const toji = selectVolume(
      { ...dune, libraryBookId: 41, title: '토지' },
      { volume: 'v.3', title: null, pageCount: null, isbn: null, callNo: null },
    );
    expect(toji.readerPages).toBe(true);
    expect(selectVolume(dune, dune.volumes![0]).readerPages).toBe(false);
    expect(readingLogInputError([{ selectedBook: toji, readPages: '30' }], 30, null)).toContain(
      '마지막 쪽 번호',
    );
    expect(
      readingLogInputError(
        [{ selectedBook: { ...toji, pageCount: 412 }, readPages: '30' }],
        30,
        null,
      ),
    ).toBe('');
  });
});

describe('관리자 직접 등록과 안내 메일 선택', () => {
  it('문의에서 넘긴 학번·도서·사유를 채우고 대회 기간 안 날짜만 고르게 한다', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ManualLogPanel
          eventId={1}
          startDate="2026-12-01"
          endDate="2026-12-31"
          today="2026-12-11"
          draft={{ studentNo: '20260001', query: '듄', reason: '문의 #3' }}
          onSubmit={() => Promise.reject(new Error('unused'))}
          onDone={() => undefined}
          onClose={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('독서일지 직접 등록');
    expect(html).toContain('value="20260001"');
    expect(html).toContain('min="2026-12-01"');
    expect(html).toContain('max="2026-12-11"');
    expect(html).toContain('문의 #3');
    expect(html).toContain('등록하고 승인');
  });

  it('메일 선택지는 체크 상태를 그대로 보여 준다', () => {
    const html = renderToStaticMarkup(<NoticeMailToggle checked onChange={() => undefined} />);
    expect(html).toContain('checked');
    expect(html).toContain('참가자에게 이메일로도 알리기');
  });
});
