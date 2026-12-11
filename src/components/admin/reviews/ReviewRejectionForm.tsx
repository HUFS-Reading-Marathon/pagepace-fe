import { useEffect, useRef, useState } from 'react';
import { REVIEW_REJECTION_PRESETS } from '../../../types/adminReviewImport';
import NoticeMailToggle from '../mail/NoticeMailToggle';

/** 사서가 고르는 문장 초안. label은 버튼에 보이는 짧은 이름입니다. */
export type ReviewNoticePreset = { key: string; label: string; text: string };

const REJECTION_PRESETS: ReviewNoticePreset[] = REVIEW_REJECTION_PRESETS.map((text) => ({
  key: text,
  label: text.split('.')[0],
  text,
}));

type ReviewRejectionFormProps = {
  /** 같은 화면에 여러 개가 있어도 id가 겹치지 않게 합니다. */
  idPrefix: string;
  /** reject: 미승인하고 사유 안내, guide: 미승인 없이 보완할 점만 안내 */
  mode?: 'reject' | 'guide';
  /** 반영 불가 사유로 만든 초안 등 */
  initialReason?: string;
  /** 경우별 초안. 없으면 미승인용 기본 사유를 보여 줍니다. */
  presets?: ReviewNoticePreset[];
  busy: boolean;
  onCancel: () => void;
  /** notify: 처리 뒤 참가자에게 안내 메일도 보냅니다. */
  onSubmit: (reason: string, notify: boolean) => Promise<void>;
};

/**
 * 서평 미승인 사유 또는 보완 안내 입력. 입력한 문장은 참가자의 나의 현황에 그대로 보이므로
 * 참가자에게 하는 말로 씁니다. 상위가 <form>일 수 있어 자체 form 없이 버튼으로 보냅니다.
 */
function ReviewRejectionForm({
  idPrefix,
  mode = 'reject',
  initialReason = '',
  presets,
  busy,
  onCancel,
  onSubmit,
}: ReviewRejectionFormProps) {
  const guide = mode === 'guide';
  const [reason, setReason] = useState(initialReason);
  const [notify, setNotify] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const trimmed = reason.trim();
  const choices = presets ?? REJECTION_PRESETS;

  useEffect(() => {
    field.current?.focus();
  }, []);

  return (
    <section
      className="admin-review-detail__section admin-review-reject"
      aria-labelledby={`${idPrefix}RejectTitle`}
    >
      <h3 id={`${idPrefix}RejectTitle`}>{guide ? '보완 안내 작성' : '미승인 사유 작성'}</h3>
      <p className="admin-review-reject__help">
        {guide
          ? '미승인하지 않고 안내만 보냅니다. 대조 결과는 그대로 두며, 참가자가 서평을 다시 저장하면 다음 엑셀에서 새로 대조됩니다.'
          : '거리는 반영되지 않고 미승인 보기로 옮겨집니다.'}{' '}
        작성한 문장은 참가자의 나의 현황에 그대로 보입니다.
      </p>
      <div className="admin-review-reject__presets" role="group" aria-label="문장 초안">
        {choices.map((preset) => (
          <button
            key={preset.key}
            type="button"
            aria-pressed={reason === preset.text}
            disabled={busy}
            onClick={() => setReason(preset.text)}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <textarea
        ref={field}
        id={`${idPrefix}RejectReason`}
        aria-label={guide ? '보완 안내 내용' : '미승인 사유'}
        rows={guide ? 5 : 3}
        maxLength={1000}
        disabled={busy}
        placeholder={
          guide
            ? '초안을 고르거나 직접 작성해 주세요.'
            : '예: 서평 분량이 200자 미만입니다. 200자 이상으로 보완해 다시 저장해 주세요.'
        }
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="admin-review-reject__actions">
        <NoticeMailToggle checked={notify} disabled={busy} onChange={setNotify} />
        <small>{trimmed.length.toLocaleString('ko-KR')} / 1,000자</small>
        <button type="button" className="admin-button" disabled={busy} onClick={onCancel}>
          취소
        </button>
        <button
          type="button"
          className="admin-button admin-button--primary"
          disabled={busy || !trimmed}
          aria-busy={busy}
          onClick={() => void onSubmit(trimmed, notify)}
        >
          {guide ? '안내 보내기' : '미승인하고 사유 안내'}
        </button>
      </div>
    </section>
  );
}

export default ReviewRejectionForm;
