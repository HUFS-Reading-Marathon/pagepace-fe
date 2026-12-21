import { useEffect, useState } from 'react';
import { getApiErrorMessage } from '../../../api/apiClient';
import {
  getNoticeMails,
  previewNoticeMail,
  sendNoticeMail,
  type NoticeMailDelivery,
  type NoticeMailKind,
} from '../../../api/noticeMailApi';
import { formatKoDateTime24 } from '../../../utils/date';
import NoticeMailPreviewButton from './NoticeMailPreviewButton';
import './notice-mail.css';

const STATUS_TEXT: Record<NoticeMailDelivery['status'], string> = {
  PENDING: '발송 중',
  SENT: '발송 완료',
  FAILED: '발송 실패',
  CANCELED: '보내지 않음(처리 취소)',
};

type Props = {
  kind: NoticeMailKind;
  targetId: number;
  /** 처리 직후 "메일로도 알리기"로 요청한 결과를 바로 보여 줄 때 */
  initial?: NoticeMailDelivery | null;
};

/**
 * 안내 메일 상태와 보내기/다시 보내기. 이 기능 전에 처리한 문의·반려도 여기서 보낼 수 있습니다.
 * 발송은 서버가 차례로 처리하므로, 요청 뒤 몇 초 동안 상태를 다시 확인합니다.
 */
export default function NoticeMailLine({ kind, targetId, initial = null }: Props) {
  const [delivery, setDelivery] = useState<NoticeMailDelivery | null>(initial);
  const [loaded, setLoaded] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = delivery?.status === 'PENDING';

  useEffect(() => {
    let active = true;
    const load = () =>
      getNoticeMails(kind, [targetId])
        .then((rows) => {
          if (active) setDelivery(rows[0] ?? null);
        })
        .catch(() => undefined)
        .finally(() => {
          if (active) setLoaded(true);
        });
    if (!loaded || pending) {
      const timer = window.setTimeout(load, loaded ? 2000 : 0);
      return () => {
        active = false;
        window.clearTimeout(timer);
      };
    }
    return () => {
      active = false;
    };
  }, [kind, targetId, loaded, pending]);

  const send = async () => {
    if (busy) return;
    if (
      delivery?.status === 'SENT' &&
      !window.confirm('이미 보낸 안내입니다. 같은 내용을 다시 보낼까요?')
    )
      return;
    setBusy(true);
    setError('');
    try {
      setDelivery(await sendNoticeMail(kind, targetId));
    } catch (failure) {
      setError(getApiErrorMessage(failure, '메일을 보내지 못했습니다.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="notice-mail-line" aria-live="polite">
      <span className="notice-mail-line__state" data-status={delivery?.status ?? 'NONE'}>
        {!loaded
          ? '메일 발송 이력 확인 중…'
          : delivery
            ? `${STATUS_TEXT[delivery.status]} · ${delivery.recipient} · ${formatKoDateTime24(
                delivery.sentAt ?? delivery.requestedAt,
              )}`
            : '안내 메일을 보내지 않았습니다.'}
      </span>
      <button
        type="button"
        className="admin-button"
        disabled={busy || pending || !loaded}
        onClick={() => void send()}
      >
        {busy ? '요청 중…' : delivery ? '메일 다시 보내기' : '메일 보내기'}
      </button>
      <NoticeMailPreviewButton
        load={() => previewNoticeMail(kind, targetId)}
        disabled={busy || !loaded}
      />
      {error && (
        <span className="notice-mail-line__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
