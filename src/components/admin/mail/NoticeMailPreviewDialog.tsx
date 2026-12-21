import { useEffect, useRef } from 'react';
import './notice-mail-preview.css';

export type NoticeMailPreview = { subject: string; recipient: string; html: string };

type Props = {
  preview: NoticeMailPreview | null;
  error?: string;
  onClose: () => void;
};

/** 안내 메일을 보내기 전에, 참가자가 받을 모양 그대로 보여 주는 창 */
export default function NoticeMailPreviewDialog({ preview, error, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="mail-preview"
      aria-labelledby="mail-preview-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <h2 id="mail-preview-title">안내 메일 미리보기</h2>
          {preview && (
            <dl>
              <div>
                <dt>제목</dt>
                <dd>{preview.subject}</dd>
              </div>
              <div>
                <dt>받는 사람</dt>
                <dd>{preview.recipient}</dd>
              </div>
            </dl>
          )}
        </div>
        <button type="button" className="admin-button" onClick={onClose}>
          닫기
        </button>
      </header>
      {error ? (
        <p className="mail-preview__message" role="alert">
          {error}
        </p>
      ) : preview ? (
        <iframe
          className="mail-preview__frame"
          title="안내 메일 본문"
          sandbox=""
          srcDoc={preview.html}
        />
      ) : (
        <p className="mail-preview__message" role="status">
          미리보기를 만드는 중입니다.
        </p>
      )}
    </dialog>
  );
}
