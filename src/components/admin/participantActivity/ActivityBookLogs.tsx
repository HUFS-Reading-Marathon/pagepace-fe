import { useMemo, useState } from 'react';
import type { ParticipantActivity } from '../../../api/adminParticipantActivityApi';
import {
  ACTIVITY_COLUMNS,
  ACTIVITY_LOG_STATUS_LABELS,
  DEFAULT_ACTIVITY_SORT,
  groupLogsByBook,
  isReviewApproved,
  sortActivityGroups,
  type ActivityColumn,
} from '../../../types/participantActivity';
import { formatKoDateTime24 } from '../../../utils/date';
import ColumnResizeHandle from '../table/ColumnResizeHandle';
import SortHeaderButton from '../table/SortHeaderButton';
import { nextSort } from '../table/sorting';
import { useColumnSizing } from '../table/tableColumns';
import { ACTIVITY_COLUMN_KEYS, ACTIVITY_MIN_WIDTH, defaultActivityWidths } from './activityColumns';
import '../../../styles/admin-participants.css';

type Props = { activity: ParticipantActivity };

/**
 * 책별 독서일지 이력 표. 같은 책의 도서 정보·승인 쪽수·서평은 행을 병합하고,
 * 제출 일시·쪽수·일지 상태는 일지마다 보여 줍니다. 참가자 명단 표처럼 열 너비 조절과 정렬을 지원합니다.
 */
export default function ActivityBookLogs({ activity }: Props) {
  const [sort, setSort] = useState(DEFAULT_ACTIVITY_SORT);
  const { container, viewport, custom, resize, resetWidth } = useColumnSizing<ActivityColumn>();
  const widths = { ...defaultActivityWidths(viewport), ...custom };
  const tableWidth = ACTIVITY_COLUMN_KEYS.reduce((total, key) => total + widths[key], 0);
  const groups = useMemo(
    () => sortActivityGroups(groupLogsByBook(activity), sort),
    [activity, sort],
  );
  return (
    <div
      ref={container}
      className="roster-scroll activity-scroll"
      tabIndex={0}
      role="region"
      aria-label="독서일지 이력 표"
    >
      <table className="roster-table activity-table" style={{ width: tableWidth }}>
        <caption className="sr-only">책별 독서일지 이력</caption>
        <colgroup>
          {ACTIVITY_COLUMN_KEYS.map((key) => (
            <col key={key} style={{ width: widths[key] }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {ACTIVITY_COLUMN_KEYS.map((key) => {
              const direction = key === sort.column ? sort.direction : undefined;
              return (
                <th key={key} scope="col" data-column={key} aria-sort={direction}>
                  <SortHeaderButton
                    label={ACTIVITY_COLUMNS[key]}
                    direction={direction}
                    onSort={() => setSort((current) => nextSort(current, key))}
                  />
                  <ColumnResizeHandle
                    label={ACTIVITY_COLUMNS[key]}
                    width={widths[key]}
                    minWidth={ACTIVITY_MIN_WIDTH[key]}
                    onChange={(width) => resize(key, width)}
                    onReset={() => resetWidth(key)}
                  />
                </th>
              );
            })}
          </tr>
        </thead>
        {!groups.length ? (
          <tbody>
            <tr>
              <td colSpan={ACTIVITY_COLUMN_KEYS.length} className="roster-empty">
                제출한 독서일지가 없습니다.
              </td>
            </tr>
          </tbody>
        ) : (
          groups.map(({ key, title, book, entries }) => {
            const approved = isReviewApproved(book);
            const span = entries.length;
            const pages = book
              ? `${book.approvedReadPages.toLocaleString()} / ${book.totalBookPages.toLocaleString()}쪽`
              : '—';
            return (
              <tbody key={key}>
                {entries.map(({ log, readPages }, index) => {
                  const status = ACTIVITY_LOG_STATUS_LABELS[log.status];
                  const reason = log.status === 'REJECTED' && log.adminComment;
                  return (
                    <tr key={log.readingLogId} data-locked="">
                      {index === 0 && (
                        <>
                          <th scope="rowgroup" rowSpan={span} data-column="title" title={title}>
                            {title}
                          </th>
                          <td rowSpan={span} data-column="author" title={book?.author ?? undefined}>
                            {book?.author || '—'}
                          </td>
                          <td
                            rowSpan={span}
                            data-column="publisher"
                            title={book?.publisher ?? undefined}
                          >
                            {book?.publisher || '—'}
                          </td>
                          <td rowSpan={span} data-column="approved" title={pages}>
                            {pages}
                          </td>
                          <td
                            rowSpan={span}
                            data-column="review"
                            data-approved={approved || undefined}
                            title={
                              approved && book?.reviewVerifiedAt
                                ? '승인 ' + formatKoDateTime24(book.reviewVerifiedAt)
                                : undefined
                            }
                          >
                            {approved ? '승인' : '미승인'}
                          </td>
                        </>
                      )}
                      <td data-column="submittedAt">{formatKoDateTime24(log.submittedAt)}</td>
                      <td data-column="pages">{readPages.toLocaleString()}쪽</td>
                      <td
                        data-column="status"
                        data-status={log.status}
                        title={reason ? `${status} · 사유: ${reason}` : status}
                      >
                        {reason ? `${status} · ${reason}` : status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })
        )}
      </table>
    </div>
  );
}
