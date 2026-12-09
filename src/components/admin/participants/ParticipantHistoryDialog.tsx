import { useEffect, useRef } from 'react';
import type { RosterRow } from '../../../api/adminRosterApi';
import { useParticipantActivity } from '../../../hooks/useParticipantActivity';
import ContentSkeleton from '../../layout/ContentSkeleton';
import ParticipantActivityView from '../participantActivity/ParticipantActivityView';

type Props = {
  row: RosterRow & { participationId: number };
  onClose: () => void;
};

/** 참가자 명단의 '이력조회'로 여는 창: 독서일지 제출·승인 이력과 책별 서평 승인 여부 */
export default function ParticipantHistoryDialog({ row, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { activity, error, reload } = useParticipantActivity(row.participationId);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="roster-detail roster-history"
      aria-labelledby="roster-history-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <h2 id="roster-history-title">{row.name} 이력</h2>
          <p>{[row.studentNo, row.department, row.courseName].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" className="roster-btn" onClick={onClose}>
          닫기
        </button>
      </header>
      <div className="roster-history-body">
        {error ? (
          <p className="roster-error" role="alert">
            {error}{' '}
            <button type="button" className="roster-link" onClick={reload}>
              다시 불러오기
            </button>
          </p>
        ) : activity ? (
          <ParticipantActivityView activity={activity} />
        ) : (
          <ContentSkeleton variant="detail" label="이력을 불러오는 중입니다." />
        )}
      </div>
    </dialog>
  );
}
