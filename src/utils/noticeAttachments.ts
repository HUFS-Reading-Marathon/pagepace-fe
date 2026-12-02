export const NOTICE_IMAGE_ACCEPT = '.jpg,.jpeg,.png,.gif,.webp';
export const NOTICE_DOCUMENT_ACCEPT = '.pdf,.hwp,.hwpx,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip';
export const NOTICE_FILE_ACCEPT = NOTICE_IMAGE_ACCEPT + ',' + NOTICE_DOCUMENT_ACCEPT;

const extensions = new Set(NOTICE_FILE_ACCEPT.split(','));
const imageExtensions = new Set(NOTICE_IMAGE_ACCEPT.split(','));
const MIB = 1024 * 1024;

export function isNoticeImageFile(file: File) {
  return imageExtensions.has(file.name.slice(file.name.lastIndexOf('.')).toLowerCase());
}

export function validateNoticeFiles(existing: ReadonlyArray<{ size: number }>, files: File[]) {
  if (existing.length + files.length > 5)
    return '첨부파일은 공지 한 건에 최대 5개까지 등록할 수 있습니다.';
  for (const file of files) {
    const dot = file.name.lastIndexOf('.');
    if (dot < 1 || !extensions.has(file.name.slice(dot).toLowerCase()))
      return `${file.name}은(는) 첨부할 수 없는 형식입니다. 사진, PDF, 한글, 오피스 문서, TXT, ZIP을 선택해 주세요.`;
    if (!file.size) return `${file.name}은(는) 비어 있는 파일입니다.`;
    if (file.size > 5 * MIB) return `${file.name}의 크기가 5MB를 넘습니다.`;
  }
  return [...existing, ...files].reduce((sum, item) => sum + item.size, 0) > 10 * MIB
    ? '첨부파일의 전체 크기는 10MB 이하여야 합니다.'
    : null;
}
