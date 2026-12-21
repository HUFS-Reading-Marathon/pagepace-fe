import NoticeMailPreviewButton from './NoticeMailPreviewButton';
import type { NoticeMailPreview } from './NoticeMailPreviewDialog';
import './notice-mail.css';

type Props = {
  checked: boolean;
  disabled?: boolean;
  label?: string;
  onChange: (checked: boolean) => void;
  /** 있으면 옆에 '메일 미리보기' 버튼을 둡니다. 보내기 전에 받을 메일을 확인합니다. */
  preview?: () => Promise<NoticeMailPreview | null | undefined>;
  /** 미리 볼 내용이 아직 없을 때(사유 미입력 등) 버튼을 끕니다. */
  previewDisabled?: boolean;
};

/** 처리와 함께 참가자에게 안내 메일을 보낼지 고르는 선택지. 처리 뒤 메일 발송을 따로 요청합니다. */
export default function NoticeMailToggle({
  checked,
  disabled,
  label = '참가자에게 이메일로도 알리기',
  onChange,
  preview,
  previewDisabled,
}: Props) {
  const toggle = (
    <label className="notice-mail-toggle">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
  if (!preview) return toggle;
  return (
    <span className="notice-mail-toggle-row">
      {toggle}
      <NoticeMailPreviewButton
        load={preview}
        disabled={disabled || previewDisabled}
        className="admin-button notice-mail-toggle-row__preview"
      />
    </span>
  );
}
