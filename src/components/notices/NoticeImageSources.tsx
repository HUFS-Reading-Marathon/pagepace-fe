import { createContext, useContext, useEffect, useState } from 'react';
import { getNoticeAttachment, type NoticeAttachment } from '../../api/noticeApi';

export const NoticeImageSources = createContext<{
  noticeId?: number;
  attachments?: NoticeAttachment[];
  pending?: ReadonlyMap<string, File>;
  admin?: boolean;
}>({});

export function useNoticeImageSource(inlineKey: string) {
  const { noticeId, attachments, pending, admin = false } = useContext(NoticeImageSources);
  const file = pending?.get(inlineKey);
  const saved = attachments?.find((item) => item.inlineKey === inlineKey);
  const attachmentId =
    saved && /^image\/(jpeg|png|gif|webp)$/i.test(saved.contentType)
      ? saved.attachmentId
      : undefined;
  const [result, setResult] = useState<{ source: File | number; url: string; error: string }>();

  useEffect(() => {
    if (!file && (!noticeId || !attachmentId)) return;
    const controller = new AbortController();
    let url = '';
    const source = file ?? attachmentId!;
    async function load() {
      try {
        const blob =
          file ?? (await getNoticeAttachment(noticeId!, attachmentId!, admin, controller.signal));
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setResult({ source, url, error: '' });
      } catch {
        if (!controller.signal.aborted)
          setResult({ source, url: '', error: '본문 사진을 불러오지 못했습니다.' });
      }
    }
    void load();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, noticeId, attachmentId, admin]);

  if (!file && !attachmentId) return { url: '', error: '본문 사진을 찾을 수 없습니다.' };
  return result && result.source === (file ?? attachmentId) ? result : { url: '', error: '' };
}
