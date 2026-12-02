import { expect, it, vi } from 'vitest';
import { apiRequest } from '../src/api/apiClient';
import { loadFaqsForOrdering, loadInquiryPage, saveFaqOrder } from '../src/api/inquiryApi';

vi.mock('../src/api/apiClient', () => ({ apiRequest: vi.fn(), ApiError: class extends Error {} }));

it('처리 전 문의가 여러 페이지여도 오래된 순으로 누락이나 중복 없이 이어진다', async () => {
  const items = Array.from({ length: 32 }, (_, index) => ({ id: 32 - index }));
  vi.mocked(apiRequest).mockImplementation(async (path) => {
    const query = new URL(path, 'http://localhost').searchParams;
    expect(query.get('pending')).toBe('true');
    const page = Number(query.get('page'));
    return { items: items.slice(page * 15, (page + 1) * 15), total: 32, pages: 3 };
  });
  const result = await Promise.all(
    [0, 1, 2].map((page) => loadInquiryPage('pending', true, '', page, true)),
  );
  expect(result.map((page) => page.items.length)).toEqual([15, 15, 2]);
  expect(result.flatMap((page) => page.items.map((item) => item.id))).toEqual(
    Array.from({ length: 32 }, (_, index) => index + 1),
  );
});

it('검색과 관계없이 모든 페이지의 비공개 FAQ를 포함하고 원래 순서와 새 순서를 같이 저장한다', async () => {
  const ids = Array.from({ length: 32 }, (_, index) => 200 - index);
  const changed = [...ids.slice(15), ...ids.slice(0, 15)];
  vi.mocked(apiRequest).mockImplementation(async (path, options) => {
    if (options?.method === 'PUT') {
      expect(path).toBe('/api/admin/inquiries/faqs/order');
      expect(JSON.parse(String(options.body))).toEqual({ previousIds: ids, orderedIds: changed });
      return null;
    }
    const url = new URL(path, 'http://localhost');
    expect(url.pathname).toBe('/api/admin/inquiries');
    expect(url.searchParams.get('kind')).toBe('FAQ');
    expect(url.searchParams.get('q')).toBe('');
    const page = Number(url.searchParams.get('page'));
    return {
      items: ids.slice(page * 15, (page + 1) * 15).map((id) => ({ id, publicEntry: id % 2 === 0 })),
      total: ids.length,
      pages: 3,
    };
  });
  const items = await loadFaqsForOrdering();
  expect(items.map((item) => item.id)).toEqual(ids);
  expect(items.filter((item) => !item.publicEntry)).toHaveLength(16);
  expect(await saveFaqOrder(ids, changed)).toBeNull();
});

it('순서 편집 도중 페이지가 달라져 중복된 항목이 섞이면 재조회를 요청한다', async () => {
  vi.mocked(apiRequest).mockImplementation(async (path) => {
    const page = Number(new URL(path, 'http://localhost').searchParams.get('page'));
    return {
      items: (page === 0 ? Array.from({ length: 15 }, (_, i) => i + 1) : [15]).map((id) => ({
        id,
      })),
      total: 16,
      pages: 2,
    };
  });
  await expect(loadFaqsForOrdering()).rejects.toThrow('다시 불러와');
});
