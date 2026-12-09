import type { ParticipantActivity } from '../../../api/adminParticipantActivityApi';
import ActivityBookLogs from './ActivityBookLogs';
import ActivitySummary from './ActivitySummary';
import './participant-activity.css';

type Props = { activity: ParticipantActivity };

/** 참가자 한 명의 요약과 책별 독서일지(서평 승인 여부 포함)입니다. */
export default function ParticipantActivityView({ activity }: Props) {
  return (
    <div className="participant-activity">
      <ActivitySummary activity={activity} />
      <ActivityBookLogs activity={activity} />
    </div>
  );
}
