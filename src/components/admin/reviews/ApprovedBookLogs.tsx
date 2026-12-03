import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getApiErrorMessage } from '../../../api/apiClient';
import {
  getApprovedBookLogs,
  getSubmittedBookLogs,
  type SubmittedBookLog,
  type ReviewLogCounts,
} from '../../../api/adminReadingLogApi';
import {
  formatMeters,
  formatPages,
  REVIEW_AUTO_CREDIT_GUIDE,
} from '../../../types/adminReviewImport';
import { METERS_PER_PAGE } from '../../../constants/reading';
import { formatKoDateKey } from '../../../utils/date';

type ApprovedBookLogsProps = {
  bookId: number;
  counts?: ReviewLogCounts;
  approvedPages?: number;
  distanceToAdd?: number;
  verified?: boolean;
};

function ApprovedBookLogs({
  bookId,
  counts,
  approvedPages,
  distanceToAdd,
  verified,
}: ApprovedBookLogsProps) {
  const [open, setOpen] = useState(false);
  const [logs, setLogs] = useState<SubmittedBookLog[] | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!open && counts?.approvedLogCount !== undefined) return;
    let active = true;
    const request =
      counts?.pendingLogCount === undefined
        ? getApprovedBookLogs(bookId).then((rows) =>
            rows.map((log) => ({ ...log, status: 'APPROVED' as const })),
          )
        : getSubmittedBookLogs(bookId);
    request
      .then((rows) => {
        if (active) {
          setLogs(rows);
          setError('');
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(getApiErrorMessage(requestError, '제출 일지를 불러오지 못했습니다.'));
      });
    return () => {
      active = false;
    };
  }, [
    bookId,
    approvedPages,
    counts?.approvedLogCount,
    counts?.pendingLogCount,
    counts?.pendingReadPages,
    open,
    retry,
  ]);

  const approvedRows = logs?.filter((log) => log.status === 'APPROVED');
  const pendingRows = logs?.filter((log) => log.status === 'SUBMITTED');
  const approved = approvedRows?.length ?? counts?.approvedLogCount;
  const pending =
    counts?.pendingLogCount === undefined
      ? undefined
      : (pendingRows?.length ?? counts.pendingLogCount);
  const pendingPages =
    pendingRows?.reduce((sum, log) => sum + log.pages, 0) ?? counts?.pendingReadPages ?? 0;
  const pages = approvedRows?.reduce((sum, log) => sum + log.pages, 0) ?? approvedPages;
  let summary = `승인 독서일지${approved === undefined ? '' : ` ${approved}건`}${pages === undefined ? '' : ` · ${formatPages(pages)}`}`;
  if (approved !== undefined && pending !== undefined) {
    summary = `제출된 독서일지 ${(approved + pending).toLocaleString('ko-KR')}건`;
    if (pending === 0) summary += ` · ${formatPages(pages ?? 0)}`;
    else if (approved === 0) summary += ` · ${formatPages(pendingPages)} (검토 대기)`;
    else
      summary += ` · 승인 ${approved}건 (${formatPages(pages ?? 0)}) · 검토 대기 ${pending}건 (${formatPages(pendingPages)})`;
  }
  return (
    <>
      <details className="admin-reviews__logs" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>{summary}</summary>
        {error ? (
          <p className="admin-reviews__logs-message" role="alert">
            {error}{' '}
            <button type="button" className="admin-button" onClick={() => setRetry(retry + 1)}>
              다시 조회
            </button>
          </p>
        ) : logs === null ? (
          <p className="admin-reviews__logs-message" role="status">
            조회 중입니다.
          </p>
        ) : logs.length === 0 ? (
          <p className="admin-reviews__logs-message">표시할 일지가 없습니다.</p>
        ) : (
          <ul className="admin-reviews__logs-list" aria-label="제출된 독서일지 목록">
            {logs.map((log) => (
              <li key={log.readingLogId}>
                <Link to={`/admin/logs?eventId=${log.eventId}&logId=${log.readingLogId}`}>
                  <span>{formatKoDateKey(log.readingDate)}</span>
                  <span className="admin-reviews__log-status">
                    {log.status === 'SUBMITTED' ? '검토 대기' : '승인'}
                  </span>
                  <strong>{formatPages(log.pages)}</strong>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </details>
      {(distanceToAdd !== undefined || verified) && (
        <div className="admin-reviews__distance">
          {distanceToAdd !== undefined && (
            <div>
              <span>
                {distanceToAdd === 0 && (pending ?? 0) > 0
                  ? '서평만 먼저 확인'
                  : '이번에 추가할 거리'}
              </span>
              <strong>{formatMeters(distanceToAdd)}</strong>
            </div>
          )}
          {(verified || (distanceToAdd ?? 0) > 0 || (pending ?? 0) > 0) && (
            <p>
              {pendingPages > 0 && (
                <>
                  검토 대기 {formatPages(pendingPages)}가 모두 승인되면{' '}
                  {formatMeters(pendingPages * METERS_PER_PAGE)}가 추가됩니다.
                  <br />
                </>
              )}
              {REVIEW_AUTO_CREDIT_GUIDE}
            </p>
          )}
        </div>
      )}
    </>
  );
}

export default ApprovedBookLogs;
