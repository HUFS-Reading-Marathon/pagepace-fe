import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../src/api/apiClient';
import {
  clearAuthStorage,
  getAccessToken,
  getSessionAccountId,
  saveAuthSession,
  startGuestSession,
} from '../src/auth/authStorage';

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

afterEach(() => vi.unstubAllGlobals());

it('두 탭에서 서로 다른 계정으로 로그인하고 한 계정만 로그아웃한다', () => {
  vi.stubGlobal('localStorage', storage());
  const adminTab = storage();
  const studentTab = storage();
  vi.stubGlobal('sessionStorage', adminTab);
  saveAuthSession('admin-access', 'admin', 1);
  vi.stubGlobal('sessionStorage', studentTab);
  expect(getAccessToken()).toBe('admin-access');
  startGuestSession();
  saveAuthSession('student-access', 'student', 2);
  vi.stubGlobal('sessionStorage', adminTab);
  expect(getAccessToken()).toBe('admin-access');
  expect(getSessionAccountId()).toBe('1');
  clearAuthStorage();
  expect(getAccessToken()).toBeNull();
  vi.stubGlobal('sessionStorage', studentTab);
  expect(getAccessToken()).toBe('student-access');
});

it('계정 전환 뒤에 돌아온 이전 갱신으로 토큰을 덮어쓰거나 요청을 재실행하지 않는다', async () => {
  vi.stubGlobal('localStorage', storage());
  vi.stubGlobal('sessionStorage', storage());
  saveAuthSession('admin-access', 'admin', 1);
  const pending = Promise.withResolvers<Response>();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockReturnValueOnce(pending.promise);
  vi.stubGlobal('fetch', fetch);
  const request = apiRequest('/api/me');
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(new Headers(fetch.mock.calls[1][1].headers).get('X-PagePace-Session')).toBe('1');
  saveAuthSession('reader-access', 'reader', 2);
  pending.resolve(
    Response.json({
      success: true,
      code: 'OK',
      message: '',
      data: { accountId: 1, accessToken: 'renewed-admin' },
    }),
  );
  await expect(request).rejects.toMatchObject({ code: 'AUTH_REQUEST_CANCELLED' });
  expect(getAccessToken()).toBe('reader-access');
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('비로그인 탭의 401은 다른 계정 쿠키로 재시도하지 않는다', async () => {
  vi.stubGlobal('localStorage', storage());
  vi.stubGlobal('sessionStorage', storage());
  startGuestSession();
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetch);
  await expect(apiRequest('/api/me')).rejects.toMatchObject({ status: 401 });
  expect(fetch).toHaveBeenCalledTimes(1);
});
