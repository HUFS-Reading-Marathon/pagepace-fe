import {
  clearAuthStorage,
  emitAuthChange,
  getAccessToken,
  getSessionAccountId,
  saveAccessToken,
} from '../auth/authStorage';
import { MOCK_MODE } from '../mocks/mockMode';
import type { ApiResponse } from '../auth/authTypes';

type ApiRequestOptions = RequestInit & {
  skipAuth?: boolean;
  skipRefresh?: boolean;
};

const pendingRefresh = new Map<string, Promise<void>>();

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status = 0, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** ApiError면 서버 메시지를, 그 외 오류면 fallback 문구를 돌려줍니다. */
export function getApiErrorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

function isApiResponse(value: unknown): value is ApiResponse<unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const response = value as Record<string, unknown>;

  return (
    typeof response.success === 'boolean' &&
    typeof response.code === 'string' &&
    typeof response.message === 'string' &&
    'data' in response
  );
}

async function parseApiResponse<T>(response: Response) {
  const text = await response.text();

  if (!text) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(text);

    return isApiResponse(parsed) ? (parsed as ApiResponse<T>) : null;
  } catch {
    return null;
  }
}

function getHttpErrorMessage(status: number) {
  if (status === 400) {
    return '입력한 정보를 다시 확인해 주세요.';
  }

  if (status === 401) {
    return '학번/교번/사번 또는 비밀번호가 올바르지 않습니다.';
  }

  if (status === 403) {
    return '요청을 처리할 권한이 없습니다.';
  }

  if (status >= 500) {
    return '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  }

  return '요청을 처리하는 중 오류가 발생했습니다.';
}

/**
 * 목데이터 모드(개발 서버 전용)에서는 실제 서버 대신 메모리 목 API가 응답합니다.
 * 운영 빌드에서는 import.meta.env.DEV가 false라 이 경로와 목 코드가 번들에 포함되지 않습니다.
 */
async function sendMockRequest(path: string, init: RequestInit) {
  const { handleMockRequest } = await import('../mocks/mockHandlers');
  return handleMockRequest(path, init);
}

async function requestResponse(
  path: string,
  options: ApiRequestOptions,
  accept: string,
): Promise<Response> {
  const {
    skipAuth = false,
    skipRefresh = false,
    headers: initialHeaders,
    ...fetchOptions
  } = options;
  const headers = new Headers(initialHeaders);
  const token = skipAuth ? null : getAccessToken();
  const account = token ? getSessionAccountId() : null;

  headers.set('Accept', accept);

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;

  try {
    const init: RequestInit = { ...fetchOptions, headers, credentials: 'include' };
    response =
      import.meta.env.DEV && MOCK_MODE
        ? await sendMockRequest(path, init)
        : await fetch(path, init);
  } catch {
    throw new ApiError(
      '서버에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요.',
      0,
      'NETWORK_ERROR',
    );
  }

  if (token && (account !== getSessionAccountId() || !getAccessToken())) {
    throw new ApiError('로그인 계정이 변경되었습니다.', 0, 'AUTH_REQUEST_CANCELLED');
  }
  if (response.status === 401 && token && !skipRefresh) {
    try {
      await refreshAccessToken(token, account);
    } catch (error) {
      // 백엔드는 리프레시 쿠키가 없으면 400(REFRESH_REQUIRED), 무효·만료·비활성 계정이면 401을 돌려줍니다.
      // 둘 다 세션을 되살릴 수 없으므로 정리하고, 네트워크 오류·5xx는 다음 요청에서 다시 시도합니다.
      if (
        error instanceof ApiError &&
        (error.status === 400 || error.status === 401) &&
        getSessionAccountId() === account &&
        getAccessToken() === token
      ) {
        clearAuthStorage();
        emitAuthChange();
      }
      throw error;
    }
    if (account !== getSessionAccountId() || !getAccessToken()) {
      throw new ApiError('로그인 계정이 변경되었습니다.', 0, 'AUTH_REQUEST_CANCELLED');
    }
    return requestResponse(path, { ...options, skipRefresh: true }, accept);
  }
  return response;
}

export async function requestBlob(path: string, options: ApiRequestOptions = {}) {
  const response = await requestResponse(path, options, '*/*');
  if (!response.ok || response.headers.get('content-type')?.includes('application/json')) {
    const error = await parseApiResponse(response);
    throw new ApiError(
      error?.message || '첨부파일을 불러오지 못했습니다.',
      response.status,
      error?.code,
    );
  }
  return response.blob();
}

export async function downloadExcel(path: string, options: RequestInit = {}) {
  const excel = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const response = await requestResponse(path, options, excel + ', application/json');
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith(excel)) {
    const error = await parseApiResponse(response);
    throw new ApiError(
      error?.message || '엑셀 파일을 내려받지 못했습니다.',
      response.status,
      error?.code,
    );
  }
  return {
    file: await response.blob(),
    missingCallNumbers: Number(response.headers.get('X-Missing-Call-Numbers') ?? 0),
  };
}

// 동일한 조회가 진행 중인 동안만 공유합니다. 저장 전후에 시작한 조회는 서로 독립적입니다.
const pendingReads = new Map<string, Promise<unknown>>();

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T | null> {
  if ((options.method ?? 'GET') !== 'GET') {
    pendingReads.clear();
    try {
      return await requestJson<T>(path, options);
    } finally {
      pendingReads.clear();
    }
  }

  // 개별 중단 신호나 사용자 지정 헤더 등의 요청 옵션은 호출자가 소유합니다.
  if (Object.keys(options).some((name) => !['method', 'skipAuth', 'skipRefresh'].includes(name))) {
    return requestJson<T>(path, options);
  }
  const key = JSON.stringify([
    path,
    !!options.skipAuth,
    !!options.skipRefresh,
    options.skipAuth ? null : getAccessToken(),
  ]);
  const pending = pendingReads.get(key);
  if (pending) return structuredClone(await pending) as T | null;

  const request = requestJson<T>(path, options);
  pendingReads.set(key, request);
  try {
    return await request;
  } finally {
    if (pendingReads.get(key) === request) pendingReads.delete(key);
  }
}

async function requestJson<T>(path: string, options: ApiRequestOptions = {}): Promise<T | null> {
  const response = await requestResponse(path, options, 'application/json');
  const payload = await parseApiResponse<T>(response);
  if (!response.ok || !payload?.success) {
    throw new ApiError(
      payload?.message || getHttpErrorMessage(response.status),
      response.status,
      payload?.code,
    );
  }

  return payload.data;
}

async function refreshAccessToken(originalToken: string, account: string | null): Promise<void> {
  const key = account ?? 'legacy';
  const inFlight = pendingRefresh.get(key);
  if (inFlight) return inFlight;

  const renew = async () => {
    if (getSessionAccountId() !== account || getAccessToken() !== originalToken) return;

    const result = await apiRequest<{ accessToken: string; accountId?: number }>(
      '/api/auth/refresh',
      {
        method: 'POST',
        headers: account ? { 'X-PagePace-Session': account } : {},
        skipAuth: true,
        skipRefresh: true,
      },
    );
    if (getSessionAccountId() !== account || getAccessToken() !== originalToken) return;
    if (!result?.accessToken?.trim() || (account && String(result.accountId) !== account)) {
      throw new ApiError('인증 갱신 응답을 확인하지 못했습니다.', 401, 'INVALID_REFRESH_RESPONSE');
    }
    saveAccessToken(result.accessToken);
  };

  // Sibling tabs share the same account's rotating HttpOnly cookie. Only renew once at a time.
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  const request = locks ? locks.request('pagepace:refresh:' + key, renew) : renew();
  pendingRefresh.set(key, request);
  try {
    await request;
  } finally {
    pendingRefresh.delete(key);
  }
}
