import { useState } from 'react';
import { getApiErrorMessage } from '../../api/apiClient';
import { getNoticeAttachment, type NoticeAttachment } from '../../api/noticeApi';
import './notice-attachments.css';

type AttachmentProps = {
  noticeId?: number;
  attachments?: NoticeAttachment[];
  files?: File[];
  admin?: boolean;
  onRemoveSaved?: (id: number) => void;
  onRemoveFile?: (index: number) => void;
};

type RowProps = {
  noticeId?: number;
  saved?: NoticeAttachment;
  file?: File;
  admin: boolean;
  onRemove?: () => void;
};

function AttachmentRow({ noticeId, saved, file, admin, onRemove }: RowProps) {
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const fileName = saved?.fileName ?? file!.name;
  const size = saved?.size ?? file!.size;
  const attachmentId = saved?.attachmentId;

  async function download() {
    setDownloading(true);
    setError('');
    try {
      const url = URL.createObjectURL(
        file ?? (await getNoticeAttachment(noticeId!, attachmentId!, admin)),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(getApiErrorMessage(cause, '첨부파일을 내려받지 못했습니다.'));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <li>
      <div className="notice-attachments__file">
        <button
          type="button"
          className="notice-attachments__download"
          disabled={downloading}
          onClick={() => void download()}
          aria-label={`${fileName} 다운로드`}
        >
          {fileName}
        </button>
        <span>
          {size >= 1024 * 1024
            ? (size / 1024 / 1024).toFixed(1) + ' MB'
            : Math.max(1, Math.ceil(size / 1024)) + ' KB'}
        </span>
        {onRemove && (
          <button
            type="button"
            className="notice-attachments__remove"
            aria-label={`${fileName} 첨부 해제`}
            onClick={onRemove}
          >
            삭제
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </li>
  );
}

export default function NoticeAttachments({
  noticeId,
  attachments = [],
  files = [],
  admin = false,
  onRemoveSaved,
  onRemoveFile,
}: AttachmentProps) {
  const downloads = attachments.filter((item) => !item.inlineKey);
  if (!downloads.length && !files.length) return null;
  return (
    <div className={`notice-attachments${onRemoveFile ? ' notice-attachments--editing' : ''}`}>
      {!onRemoveFile && <h2>첨부파일</h2>}
      <ul aria-label="첨부파일 목록">
        {downloads.map((item) => (
          <AttachmentRow
            key={`saved-${item.attachmentId}`}
            noticeId={noticeId}
            saved={item}
            admin={admin}
            onRemove={onRemoveSaved ? () => onRemoveSaved(item.attachmentId) : undefined}
          />
        ))}
        {files.map((file, index) => (
          <AttachmentRow
            key={`file-${index}-${file.name}`}
            file={file}
            admin={admin}
            onRemove={onRemoveFile ? () => onRemoveFile(index) : undefined}
          />
        ))}
      </ul>
    </div>
  );
}
