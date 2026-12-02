import type { Notice } from '../api/noticeApi';

type NoticeState = {
  notices: Notice[];
  files: Map<number, Blob>;
  nextNoticeId: number;
  nextAttachmentId: number;
};

let memory: NoticeState | undefined;
let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('pagepace-mock-notices', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('board');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = undefined;
      reject(request.error);
    };
  }));
}

function initialState(seed: Notice[]): NoticeState {
  return {
    notices: [...seed],
    files: new Map(),
    nextNoticeId: Math.max(0, ...seed.map((notice) => notice.noticeId)) + 1,
    nextAttachmentId: 1,
  };
}

// 목 공지와 파일을 하나의 트랜잭션으로 저장해 새로고침·다른 탭에도 같은 게시 상태를 보여 줍니다.
export async function withMockNotices<T>(
  seed: Notice[],
  mode: IDBTransactionMode,
  action: (state: NoticeState) => T,
): Promise<T> {
  if (typeof indexedDB === 'undefined') {
    memory ??= initialState(seed);
    return action(memory);
  }

  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('board', mode);
    const store = tx.objectStore('board');
    const request = store.get('notices');
    let result: T;
    request.onsuccess = () => {
      try {
        const state: NoticeState = request.result ?? initialState(seed);
        result = action(state);
        if (mode === 'readwrite') store.put(state, 'notices');
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('로컬 공지를 저장하지 못했습니다.'));
  });
}

export function resetMockNotices(seed: Notice[]) {
  memory = undefined;
  if (typeof indexedDB !== 'undefined') {
    return withMockNotices(seed, 'readwrite', (state) => Object.assign(state, initialState(seed)));
  }
}

const FILE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  zip: 'application/zip',
  hwp: 'application/x-hwp',
  hwpx: 'application/hwp+zip',
  doc: 'application/msword',
  xls: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export function mockFileType(file: File) {
  return FILE_TYPES[file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase()];
}

export async function mockFileMatchesFormat(file: File) {
  const name = file.name;
  if (name.length > 200 || /[/\\\p{Cc}\p{Cf}]/u.test(name)) return false;
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'txt') return true;
  const bytes = new Uint8Array(await file.slice(0, 33).arrayBuffer());
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const text = String.fromCharCode(...bytes);
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return hex.startsWith('ffd8ff');
    case 'png':
      return bytes.length >= 33 && hex.startsWith('89504e470d0a1a0a0000000d49484452');
    case 'gif':
      return bytes.length >= 13 && /^GIF8[79]a/.test(text);
    case 'webp':
      return (
        bytes.length >= 21 &&
        text.startsWith('RIFF') &&
        text.slice(8, 12) === 'WEBP' &&
        ['VP8 ', 'VP8L', 'VP8X'].includes(text.slice(12, 16))
      );
    case 'pdf':
      return text.startsWith('%PDF-');
    case 'zip':
    case 'hwpx':
    case 'docx':
    case 'xlsx':
    case 'pptx':
      return hex.startsWith('504b0304') || hex.startsWith('504b0506');
    case 'hwp':
    case 'doc':
    case 'xls':
    case 'ppt':
      return hex.startsWith('d0cf11e0a1b11ae1');
    default:
      return false;
  }
}
