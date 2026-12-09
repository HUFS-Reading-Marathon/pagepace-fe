import AdminActionLink from '../table/AdminActionLink';
import ContentSkeleton from '../../layout/ContentSkeleton';
import ColumnResizeHandle from '../table/ColumnResizeHandle';
import SortHeaderButton from '../table/SortHeaderButton';
import { useColumnSizing, CHECK_WIDTH } from '../table/tableColumns';
import { useTableCellText } from '../table/useTableCellText';
import { MIN_WIDTH, defaultColumnWidths } from './rosterColumns';
import { rosterKey, rosterStatus } from '../../../api/adminRosterApi';
import {
  ROSTER_COLUMNS,
  rosterCell,
  type NumberedRow,
  type RosterColumn,
  type RosterSort,
} from '../../../utils/participantRoster';

const columns = Object.keys(ROSTER_COLUMNS) as RosterColumn[];
/** 등록일 다음의 '이력조회' 버튼 열(정렬·너비 조절 대상 아님) */
const HISTORY_WIDTH = 88;
type Props = {
  rows: NumberedRow[];
  selected: number | null;
  onSelect: (id: number | null) => void;
  detailHref: (row: NumberedRow) => string;
  onOpen: (row: NumberedRow) => void;
  onHistory: (row: NumberedRow) => void;
  sort: RosterSort;
  onSort: (column: RosterSort['column']) => void;
  busy: boolean;
  initialLoading?: boolean;
  message: string;
};

export default function ParticipantTable({
  rows,
  selected,
  onSelect,
  detailHref,
  onOpen,
  onHistory,
  sort,
  onSort,
  busy,
  initialLoading,
  message,
}: Props) {
  const { container, viewport, custom, resize, resetWidth } = useColumnSizing<RosterColumn>();
  const { table, fitText } = useTableCellText(!message && rows.length > 0);
  const defaults = defaultColumnWidths(viewport - HISTORY_WIDTH);
  const widths = { ...defaults, ...custom };
  const tableWidth =
    CHECK_WIDTH + HISTORY_WIDTH + columns.reduce((total, key) => total + widths[key], 0);
  return (
    <div
      ref={container}
      className="roster-scroll"
      tabIndex={0}
      role="region"
      aria-label="참가자 명단 표"
    >
      <table ref={table} className="roster-table" style={{ width: tableWidth }} aria-busy={busy}>
        <caption className="sr-only">참가자 명단</caption>
        <colgroup>
          <col style={{ width: CHECK_WIDTH }} />
          {columns.map((key) => (
            <col key={key} style={{ width: widths[key] }} />
          ))}
          <col style={{ width: HISTORY_WIDTH }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="roster-check">
              <span className="sr-only">선택</span>
            </th>
            {columns.map((key) => {
              const direction = key === sort.column ? sort.direction : undefined;
              return (
                <th key={key} scope="col" data-column={key} aria-sort={direction}>
                  {key === 'number' ? (
                    ROSTER_COLUMNS.number
                  ) : (
                    <SortHeaderButton
                      label={ROSTER_COLUMNS[key]}
                      direction={direction}
                      onSort={() => onSort(key)}
                    />
                  )}
                  <ColumnResizeHandle
                    label={ROSTER_COLUMNS[key]}
                    width={widths[key]}
                    minWidth={MIN_WIDTH[key]}
                    onChange={(width) => resize(key, width)}
                    onReset={() => resetWidth(key)}
                  />
                </th>
              );
            })}
            <th scope="col" className="roster-history-cell">
              이력
            </th>
          </tr>
        </thead>
        <tbody>
          {message ? (
            <tr>
              <td colSpan={columns.length + 2} className="roster-empty">
                {initialLoading ? <ContentSkeleton variant="table" label={message} /> : message}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const id = rosterKey(row),
                checked = selected === id,
                locked = busy || (selected !== null && !checked);
              const toggle = () => onSelect(checked ? null : id);
              return (
                <tr
                  key={id}
                  data-selected={checked || undefined}
                  data-locked={locked || undefined}
                  onClick={(e) => {
                    if (
                      !locked &&
                      !(e.target as Element).closest('a,button,input,label,[aria-disabled]')
                    )
                      toggle();
                  }}
                >
                  <td className="roster-check">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={toggle}
                      aria-label={row.name + ' 선택'}
                    />
                  </td>
                  {columns.map((key) => {
                    const value = rosterCell(row, key);
                    const visible = fitText ? fitText(key, value, widths[key]) : value;
                    return (
                      <td
                        key={key}
                        data-column={key}
                        title={value || undefined}
                        aria-label={visible !== value && key !== 'name' ? value : undefined}
                      >
                        {key === 'name' ? (
                          <AdminActionLink
                            href={detailHref(row)}
                            className="roster-name"
                            aria-label={visible !== value ? value : undefined}
                            onActivate={() => onOpen(row)}
                            disabled={locked}
                          >
                            {visible}
                          </AdminActionLink>
                        ) : (
                          <span data-status={key === 'status' ? rosterStatus(row) : undefined}>
                            {visible || '—'}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td className="roster-history-cell">
                    {row.participationId && (
                      <button
                        type="button"
                        className="roster-history-open"
                        disabled={busy}
                        onClick={() => onHistory(row)}
                      >
                        이력조회
                      </button>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
