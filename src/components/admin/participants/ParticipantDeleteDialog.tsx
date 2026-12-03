import { useEffect, useRef, useState } from 'react';
import { ApiError, getApiErrorMessage } from '../../../api/apiClient';
import {
  deleteRosterRegistration,
  ROSTER_STATUSES,
  rosterStatus,
  type RosterRow,
} from '../../../api/adminRosterApi';

type Props = {
  row: RosterRow;
  eventTitle: string;
  eventId: number;
  onCancel: () => void;
  onDeleted: () => void;
  onStale: (message: string) => void;
};

export default function ParticipantDeleteDialog({
  row,
  eventTitle,
  eventId,
  onCancel,
  onDeleted,
  onStale,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = rosterStatus(row);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  async function confirm() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await deleteRosterRegistration(eventId, row);
      onDeleted();
    } catch (e) {
      if (
        e instanceof ApiError &&
        (e.status === 404 ||
          e.code === 'APPLICATION_ALREADY_PROCESSED' ||
          e.code === 'APPLICATION_CHANGED' ||
          e.code === 'EVENT_CLOSED')
      ) {
        onStale(e.message + ' 목록을 다시 확인해 주세요.');
        return;
      }
      setError(getApiErrorMessage(e, '신청을 삭제하지 못했습니다. 다시 시도해 주세요.'));
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="roster-detail roster-delete-dialog"
      aria-labelledby="roster-delete-title"
      aria-describedby="roster-delete-message"
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting.current) onCancel();
      }}
    >
      <header>
        <h2 id="roster-delete-title">신청 삭제</h2>
      </header>
      <p id="roster-delete-message">아래 신청을 이 행사에서 삭제할까요? 회원 계정은 유지됩니다.</p>
      <dl>
        <div>
          <dt>행사</dt>
          <dd>{eventTitle}</dd>
        </div>
        <div>
          <dt>신청자</dt>
          <dd>{row.name}</dd>
        </div>
        <div>
          <dt>학번/사번</dt>
          <dd>{row.studentNo}</dd>
        </div>
        <div>
          <dt>상태</dt>
          <dd>{status ? ROSTER_STATUSES[status] : '—'}</dd>
        </div>
      </dl>
      {error && (
        <p className="roster-error" role="alert">
          {error}
        </p>
      )}
      <footer>
        <button className="roster-btn" type="button" disabled={busy} onClick={onCancel}>
          취소
        </button>
        <button
          className="roster-btn roster-danger"
          type="button"
          disabled={busy}
          onClick={confirm}
        >
          {busy ? '삭제 중…' : '신청 삭제'}
        </button>
      </footer>
    </dialog>
  );
}
