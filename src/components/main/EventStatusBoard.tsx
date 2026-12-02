import type { CurrentEvent } from '../../api/eventApi';
import { getEventStatusLabel } from '../../types/adminEvent';
import { formatKoDateKey } from '../../utils/date';

function EventStatusBoard({ event }: { event: CurrentEvent }) {
  const statusLabel = getEventStatusLabel(event.status);
  const periods = [
    { label: '신청기간', start: event.applicationStartDate, end: event.applicationEndDate },
    { label: '독서일지 접수기간', start: event.eventStartDate, end: event.eventEndDate },
  ];

  return (
    <div className="status-board status-board--schedule">
      <div className="status-board-head">
        <span>{event.roundNo ? `제${event.roundNo}회 독서마라톤` : '독서마라톤'}</span>
        {statusLabel && (
          <b className={event.status === 'APPLICATION_OPEN' ? 'is-open' : undefined}>
            {statusLabel}
          </b>
        )}
      </div>
      <dl className="hero-info-list">
        {periods.map(({ label, start, end }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <time dateTime={start}>{formatKoDateKey(start)}</time>
              {' ~ '}
              <time dateTime={end}>{formatKoDateKey(end)}</time>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default EventStatusBoard;
