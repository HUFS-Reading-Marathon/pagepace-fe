import { describe, expect, it } from 'vitest';
import { readingLogInputError } from '../src/pages/logs/readingLogInput';

const entry = (id: number, pages: string) => ({
  selectedBook: { libraryBookId: id, pageCount: 350 },
  readPages: pages,
});

describe('독서일지 작성 안내', () => {
  it('두 권에 200쪽씩 입력하면 제한에 도달해도 제출 오류를 표시하지 않는다', () => {
    expect(readingLogInputError([entry(1, '200'), entry(2, '200')], 400, null)).toBe('');
    expect(readingLogInputError([entry(1, '200'), entry(2, '201')], 401, null)).toContain('400쪽');
  });

  it('입력이 필요한 책을 표시하고 정상 입력으로 바꾸면 안내를 지운다', () => {
    const second = { selectedBook: null, readPages: '' };
    expect(readingLogInputError([entry(1, '20'), second], 20, null)).toContain('책 2의 도서');
    expect(readingLogInputError([entry(1, '20'), entry(2, '0.5')], 20.5, null)).toContain('책 2');
    expect(readingLogInputError([entry(1, '20'), entry(2, '15')], 35, null)).toBe('');
  });

  it('읽던 책에는 실제로 남은 쪽수까지 입력할 수 있다', () => {
    const book = { libraryBookId: 1, remainingPages: 10 };
    expect(readingLogInputError([entry(1, '11')], 11, book)).toContain('최대 10쪽');
    expect(readingLogInputError([entry(1, '10')], 10, book)).toBe('');
  });
});
