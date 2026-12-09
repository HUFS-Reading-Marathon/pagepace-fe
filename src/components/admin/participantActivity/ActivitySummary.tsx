import type { ParticipantActivity } from '../../../api/adminParticipantActivityApi';
import { formatReadingDistance } from '../../../types/adminReadingLog';

type Props = { activity: ParticipantActivity };

/** 일지 처리 건수, 승인 쪽수, 인정 거리, 서평 승인 권수를 요약합니다. */
export default function ActivitySummary({ activity }: Props) {
  const { summary, participant } = activity;
  const items = [
    {
      label: '독서일지',
      value: summary.logCount + '건',
      detail: `승인 ${summary.approvedLogCount} · 대기 ${summary.submittedLogCount} · 반려 ${summary.rejectedLogCount}`,
    },
    {
      label: '승인 쪽수',
      value: summary.approvedPages.toLocaleString() + '쪽',
      detail: summary.pendingPages ? `검토 대기 ${summary.pendingPages.toLocaleString()}쪽` : '',
    },
    {
      label: '인정 거리',
      value: formatReadingDistance(participant.verifiedDistanceMeter),
      detail: '',
    },
    {
      label: '서평 승인',
      value: `${summary.reviewVerifiedCount} / ${summary.reviewTargetCount}권`,
      detail: '',
    },
  ];
  return (
    <dl className="activity-summary">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>
            <strong>{item.value}</strong>
            {item.detail && <small>{item.detail}</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
