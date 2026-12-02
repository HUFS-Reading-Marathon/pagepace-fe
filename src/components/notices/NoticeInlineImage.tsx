import { useNoticeImageSource } from './NoticeImageSources';

export default function NoticeInlineImage({ inlineKey, alt }: { inlineKey: string; alt: string }) {
  const { url, error } = useNoticeImageSource(inlineKey);
  if (!url) {
    return (
      <span className="notice-body__image-message" role="status">
        {error || '사진을 불러오는 중입니다.'}
      </span>
    );
  }
  return (
    <img className="notice-body__image" src={url} alt={alt || '공지 사진'} draggable={false} />
  );
}
