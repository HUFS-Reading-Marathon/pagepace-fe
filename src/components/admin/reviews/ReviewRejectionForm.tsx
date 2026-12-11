import { useEffect, useRef, useState } from 'react';
import { REVIEW_REJECTION_PRESETS } from '../../../types/adminReviewImport';
import NoticeMailToggle from '../mail/NoticeMailToggle';

type ReviewRejectionFormProps = {
  /** 같은 화면에 여러 개가 있어도 id가 겹치지 않게 합니다. */
  idPrefix: string;
  /** 반영 불가 사유로 만든 초안 등 */
  initialReason?: string;
  busy: boolean;
  onCancel: () => void;
  /** notify: 처리 뒤 참가자에게 안내 메일도 보냅니다. */
  onSubmit: (reason: string, notify: boolean) => Promise<void>;
};

/**
 * 서평 미승인 사유 입력. 입력한 사유는 참가자의 나의 현황에 그대로 보이므로 참가자에게 하는 말로 씁니다.
 * 상위가 <form>일 수 있어 자체 form 없이 버튼으로 보냅니다.
 */
function ReviewRejectionForm({
  idPrefix,
  initialReason = '',
  busy,
  onCancel,
  onSubmit,
}: ReviewRejectionFormProps) {
  const [reason, setReason] = useState(initialReason);
  const [notify, setNotify] = useState(true);
  const field = useRef<HTMLTextAreaElement>(null);
  const trimmed = reason.trim();

  useEffect(() => {
    field.current?.focus();
  }, []);

  return (
    <section
      className="admin-review-detail__section admin-review-reject"
      aria-labelledby={`${idPrefix}RejectTitle`}
    >
      <h3 id={`${idPrefix}RejectTitle`}>참가자에게 안내할 미승인 사유</h3>
      <p className="admin-review-reject__help">
        사유는 참가자의 나의 현황 화면에 그대로 보이고, 선택하면 이메일로도 보냅니다. 거리는
        반영되지 않습니다.
      </p>
      <div className="admin-review-reject__presets" role="group" aria-label="자주 쓰는 사유">
        {REVIEW_REJECTION_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={reason === preset}
            disabled={busy}
            onClick={() => setReason(preset)}
          >
            {preset.split('.')[0]}
          </button>
        ))}
      </div>
      <textarea
        ref={field}
        id={`${idPrefix}RejectReason`}
        aria-label="미승인 사유"
        rows={3}
        maxLength={1000}
        disabled={busy}
        placeholder="예: 서평 분량이 200자 미만입니다. 200자 이상으로 보완해 다시 저장해 주세요."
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
          미승인하고 사유 안내
        </button>
      </div>
    </section>
  );
}

export default ReviewRejectionForm;
