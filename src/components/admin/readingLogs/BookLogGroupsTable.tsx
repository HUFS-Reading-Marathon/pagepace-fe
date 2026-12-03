import { Fragment, useState } from 'react';
import type { AdminReadingLogResponse } from '../../../types/adminReadingLogApi';
import { READING_LOG_STATUS_LABELS } from '../../../types/readingLog';
import AdminActionLink from '../table/AdminActionLink';
import ColumnResizeHandle from '../table/ColumnResizeHandle';
import SortHeaderButton from '../table/SortHeaderButton';
import { CHECK_WIDTH, distributeWidths, useColumnSizing } from '../table/tableColumns';
import type { BookLogGroup } from './bookLogGroups';
import type { LogSort } from './readingLogTable';

const columns = [
  'number',
  'userName',
  'studentNo',
  'bookTitle',
  'verified',
  'createdAt',
  'totalReadPages',
  'entries',
] as const;
type Column = (typeof columns)[number];
const labels: Record<Column, string> = {
  number: '순번',
  userName: '이름',
  studentNo: '학번·사번',
  bookTitle: '도서명',
  verified: '서평',
  createdAt: '최근 제출일',
  totalReadPages: '제출 쪽수',
  entries: '일지 내역',
};
const widths: Record<Column, readonly [number, number]> = {
  number: [44, 44],
  userName: [74, 104],
  studentNo: [100, 142],
  bookTitle: [150, 308],
  verified: [68, 96],
  createdAt: [144, 175],
  totalReadPages: [79, 100],
  entries: [84, 104],
};
type Props = {
  groups: BookLogGroup[];
  start: number;
  sort: LogSort;
  busy: boolean;
  recent?: number | null;
  selectedIds: ReadonlySet<number>;
  canSelect: (log: AdminReadingLogResponse) => boolean;
  check: (ids: number[], checked: boolean) => void;
  selectPage: () => void;
  selectableCount: number;
  selectedCount: number;
  onSort: (column: LogSort['column']) => void;
  onOpen: (id: number) => void;
  detailHref: (id: number) => string;
  emptyMessage: string;
};
function Selection({
  ids,
  total,
  selected,
  busy,
  label,
  onChange,
}: {
  ids?: number[];
  total: number;
  selected: number;
  busy: boolean;
  label: string;
  onChange: (value: boolean, ids: number[]) => void;
}) {
  return (
    <input
      type="checkbox"
      checked={total > 0 && selected === total}
      ref={(node) => {
        if (node) node.indeterminate = selected > 0 && selected < total;
      }}
      disabled={busy || !total}
      aria-label={label}
      onChange={(e) => onChange(e.target.checked, ids ?? [])}
    />
  );
}
export default function BookLogGroupsTable({
  groups,
  start,
  sort,
  busy,
  recent,
  selectedIds,
  canSelect,
  check,
  selectPage,
  selectableCount,
  selectedCount,
  onSort,
  onOpen,
  detailHref,
  emptyMessage,
}: Props) {
  const [expanded, setExpanded] = useState(
    () =>
      new Set(
        groups
          .filter((group) => group.logs.some(({ log }) => log.readingLogId === recent))
          .map((group) => group.key),
      ),
  );
  const { container, viewport, custom, resize, resetWidth } = useColumnSizing<Column>();
  const sizes = distributeWidths(columns, viewport - CHECK_WIDTH, widths);
  for (const key of columns) sizes[key] = custom[key] ?? sizes[key];
  const tableWidth = CHECK_WIDTH + columns.reduce((sum, key) => sum + sizes[key], 0);
  function toggle(key: string) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  return (
    <div
      ref={container}
      className="roster-scroll"
      tabIndex={0}
      role="region"
      aria-label="학생·도서별 독서일지 표"
    >
      <table
        className="roster-table log-queue__table log-books"
        style={{ width: tableWidth }}
        aria-busy={busy}
      >
        <caption className="sr-only">학생·도서별 독서일지</caption>
        <colgroup>
          <col style={{ width: CHECK_WIDTH }} />
          {columns.map((key) => (
            <col key={key} style={{ width: sizes[key] }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className="roster-check" scope="col">
              <Selection
                total={selectableCount}
                selected={selectedCount}
                busy={busy}
                label="이 페이지 승인 가능 일지 전체 선택"
                onChange={selectPage}
              />
            </th>
            {columns.map((key) => {
              const sortable =
                key === 'userName' ||
                key === 'studentNo' ||
                key === 'bookTitle' ||
                key === 'createdAt' ||
                key === 'totalReadPages';
              const direction = sort.column === key ? sort.direction : undefined;
              return (
                <th scope="col" key={key} aria-sort={direction} data-column={key}>
                  {sortable ? (
                    <SortHeaderButton
                      label={labels[key]}
                      direction={direction}
                      disabled={busy}
                      onSort={() => onSort(key)}
                    />
                  ) : (
                    labels[key]
                  )}
                  <ColumnResizeHandle
                    label={labels[key]}
                    width={sizes[key]}
                    minWidth={Math.min(widths[key][0], 74)}
                    onChange={(size) => resize(key, size)}
                    onReset={() => resetWidth(key)}
                  />
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {!groups.length ? (
            <tr>
              <td className="roster-empty" colSpan={columns.length + 1}>
                {emptyMessage}
              </td>
            </tr>
          ) : (
            groups.map((group, index) => {
              const label = group.name + ' ' + group.bookTitle;
              const opened = expanded.has(group.key);
              const children = 'book-logs-' + group.key;
              const eligible = group.logs
                .filter(({ log }) => canSelect(log))
                .map(({ log }) => log.readingLogId);
              return (
                <Fragment key={group.key}>
                  <tr
                    className="log-queue__row"
                    data-selected={
                      (eligible.length > 0 && eligible.every((id) => selectedIds.has(id))) ||
                      undefined
                    }
                  >
                    <td className="roster-check">
                      <Selection
                        ids={eligible}
                        total={eligible.length}
                        selected={eligible.filter((id) => selectedIds.has(id)).length}
                        busy={busy}
                        label={label + ' 포함 일지 전체 선택'}
                        onChange={(value, ids) => check(ids, value)}
                      />
                    </td>
                    <td data-column="number">{start + index + 1}</td>
                    <td data-column="userName" title={group.name}>
                      {group.name}
                    </td>
                    <td title={group.studentNo}>{group.studentNo}</td>
                    <td title={[group.bookTitle, group.author].filter(Boolean).join(' · ')}>
                      {group.bookTitle}
                    </td>
                    <td className="log-books__review" data-verified={group.verified}>
                      {group.verified === true ? '확인' : group.verified === false ? '미확인' : '—'}
                    </td>
                    <td data-column="createdAt">
                      <time dateTime={group.latestSubmission}>
                        {group.latestSubmission.slice(0, 10)} {group.latestSubmission.slice(11, 16)}
                      </time>
                    </td>
                    <td data-column="totalReadPages">{group.pages.toLocaleString()}쪽</td>
                    <td>
                      <button
                        type="button"
                        className="log-queue__open"
                        aria-label={
                          label +
                          ' 일지 ' +
                          group.logs.length +
                          '건 ' +
                          (opened ? '접기' : '펼치기')
                        }
                        aria-expanded={opened}
                        aria-controls={children}
                        onClick={() => toggle(group.key)}
                      >
                        {group.logs.length}건 <span aria-hidden="true">{opened ? '▴' : '▾'}</span>
                      </button>
                    </td>
                  </tr>
                  {opened && (
                    <tr id={children}>
                      <td className="log-books__entries" colSpan={columns.length + 1}>
                        <ul>
                          {group.logs.map(({ log, pages }) => (
                            <li key={log.readingLogId}>
                              <input
                                type="checkbox"
                                aria-label={
                                  label + ' ' + log.createdAt.slice(0, 10) + ' 제출 일지 선택'
                                }
                                checked={canSelect(log) && selectedIds.has(log.readingLogId)}
                                disabled={busy || !canSelect(log)}
                                onChange={(e) => check([log.readingLogId], e.target.checked)}
                              />
                              <time dateTime={log.createdAt}>
                                {log.createdAt.slice(0, 10)} {log.createdAt.slice(11, 16)}
                              </time>
                              <span>{READING_LOG_STATUS_LABELS[log.status]}</span>
                              <span>이 책 {pages.toLocaleString()}쪽</span>
                              {log.books.length > 1 && (
                                <small>
                                  일지 전체 {log.books.length}권 ·{' '}
                                  {log.totalReadPages.toLocaleString()}쪽
                                </small>
                              )}
                              <AdminActionLink
                                href={detailHref(log.readingLogId)}
                                className="log-queue__open"
                                data-log-link={log.readingLogId}
                                aria-label={
                                  label +
                                  ' ' +
                                  log.createdAt.slice(0, 10) +
                                  ' 제출 일지 ' +
                                  (log.status === 'SUBMITTED' ? '검토하기' : '상세 보기')
                                }
                                disabled={busy}
                                onActivate={() => onOpen(log.readingLogId)}
                              >
                                {log.status === 'SUBMITTED' ? '검토하기' : '상세 보기'}
                              </AdminActionLink>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
