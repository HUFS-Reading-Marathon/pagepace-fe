import './notice-mail.css';

type Props = {
  checked: boolean;
  disabled?: boolean;
  label?: string;
  onChange: (checked: boolean) => void;
};

/** 처리와 함께 참가자에게 안내 메일을 보낼지 고르는 선택지. 처리 뒤 메일 발송을 따로 요청합니다. */
export default function NoticeMailToggle({
  checked,
  disabled,
  label = '참가자에게 이메일로도 알리기',
  onChange,
}: Props) {
  return (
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
}
