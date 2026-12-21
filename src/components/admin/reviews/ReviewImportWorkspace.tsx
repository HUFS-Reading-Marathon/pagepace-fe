import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import AdminActionLink from '../table/AdminActionLink';
import { ApiError, getApiErrorMessage } from '../../../api/apiClient';
import {
  confirmImportedReview,
  getReviewImportDetail,
  getReviewImportHistory,
  uploadReviewExcel,
  type ImportedReview,
  type ReviewConfirmation,
  type ReviewImportBatch,
  type ReviewImportHistory,
} from '../../../api/reviewImportApi';
import {
  cancelReviewRejection,
  getReviewGuidanceTemplates,
  rejectImportedReview,
  resetReviewGuidanceTemplate,
  saveReviewGuidanceTemplate,
} from '../../../api/reviewRejectionApi';
import { sendNoticeMail, previewNoticeMail } from '../../../api/noticeMailApi';
import {
  REVIEW_IMPORT_VIEWS,
  formatMeters,
  formatPages,
  getDefaultCandidate,
  sumReviewCredit,
  isBulkConfirmableRow,
  isConfirmableRow,
  canRejectRow,
  isEarlyReviewRow,
  matchesReviewImportKeyword,
  suggestGuidance,
  type ReviewImportView,
  type SavedGuidanceTexts,
} from '../../../types/adminReviewImport';
import NoticeMailToggle from '../mail/NoticeMailToggle';
import { clampPage, DEFAULT_PAGE_SIZE } from '../table/pagination';
import { nextCandidateId } from '../table/queueNavigation';
import TablePagination from '../table/TablePagination';
import type { AdminReviewTarget } from '../../../api/adminReadingLogApi';
import ReviewGuidanceTemplates from './ReviewGuidanceTemplates';
import ReviewImportBulkDialog from './ReviewImportBulkDialog';
import ReviewImportDetailDialog from './ReviewImportDetailDialog';
import ReviewImportDetailPanel from './ReviewImportDetailPanel';
import ReviewImportSource from './ReviewImportSource';
import ReviewImportTable from './ReviewImportTable';
import {
  DEFAULT_REVIEW_IMPORT_SORT,
  sortForView,
  sortImportRows,
  type ReviewImportSort,
} from './reviewImportSort';
import { nextSort } from '../table/sorting';
import '../../../styles/admin-participants.css';
import './review-import-dialog.css';

export type ReviewPreview = {
  /** memberNo를 주면 그 회원의 행이 있는 묶음만, 없으면 대조 결과 전체를 다시 불러옵니다. */
  reload: (memberNo?: string) => Promise<void>;
};

type LoadedBatch = {
  batch: ReviewImportBatch;
  /** 서버 페이지(50행) 단위 행 목록. 반영 후에는 영향을 받은 페이지만 다시 불러옵니다. */
  pages: ImportedReview[][];
};

type Feedback = { message: string; isError: boolean };

const PAGE_FETCH_CONCURRENCY = 4;
const AUTO_NEXT_KEY = 'pagepace:admin:review-import-auto-next';
const LEAVE_WITH_NOTE =
  '작성 중인 검토 메모가 있습니다. 이동하면 입력한 내용이 사라집니다. 이동할까요?';

function readAutoNext() {
  try {
    return localStorage.getItem(AUTO_NEXT_KEY) !== 'false';
  } catch {
    return true;
  }
}

/**
 * 보기(상태 묶음)와 검색어에 맞는 전체 행을 정렬합니다(페이지 나누기 전).
 * 표·상세 창의 이전·다음 이동·반영 후 다음 대상이 모두 같은 순서를 씁니다.
 */
function filterRows(
  rows: ImportedReview[],
  view: ReviewImportView,
  keyword: string,
  sort: ReviewImportSort,
) {
  const statuses = REVIEW_IMPORT_VIEWS.find((item) => item.key === view)?.statuses ?? [];
  return sortImportRows(
    rows.filter((row) => statuses.includes(row.status) && matchesReviewImportKeyword(row, keyword)),
    sortForView(sort, view),
  );
}
const REFRESH_ON_ERROR_CODES = [
  'REVIEW_TOTALS_CHANGED',
  'REVIEW_NOT_ELIGIBLE',
  'REVIEW_MATCH_REQUIRED',
  'REVIEW_ALREADY_APPLIED',
  'REVOKED_EVIDENCE',
  'REVIEW_REJECTED',
];
const VIEW_ORDER: ReviewImportView[] = ['ready', 'review', 'done', 'blocked', 'rejected'];

const EMPTY_MESSAGES: Record<ReviewImportView, string> = {
  ready: '바로 반영할 수 있는 서평이 없습니다.',
  review: '확인이 필요한 서평이 없습니다.',
  done: '이 자료에서 반영한 서평이 아직 없습니다.',
  blocked: '반영할 수 없는 행이 없습니다.',
  rejected: '미승인한 서평이 없습니다.',
};

const VIEW_DESCRIPTIONS: Record<ReviewImportView, string> = {
  ready: '회원번호·도서 ID·이름이 모두 일치한 서평입니다. 표에서 골라 한 번에 반영할 수 있습니다.',
  review: '서평 원문과 작성자를 확인한 뒤 같은 책을 선택해 반영합니다.',
  done: '이 서평이나 같은 책의 다른 서평으로 이미 인정된 행입니다.',
  blocked:
    '제출 일지와 맞지 않거나 자료에 오류가 있어 반영할 수 없는 행입니다. 상세 보기에서 사유를 참가자에게 안내할 수 있습니다.',
  rejected:
    '인정하지 않고 사유를 참가자에게 안내한 서평입니다. 참가자가 서평을 고쳐 저장하면 다음 엑셀에서 새로 대조됩니다.',
};

async function fetchPages(eventId: number, batchId: number, pageIndices: number[]) {
  const details = [];

  for (let start = 0; start < pageIndices.length; start += PAGE_FETCH_CONCURRENCY) {
    const chunk = pageIndices.slice(start, start + PAGE_FETCH_CONCURRENCY);
    details.push(
      ...(await Promise.all(chunk.map((page) => getReviewImportDetail(eventId, batchId, page)))),
    );
  }

  return details;
}

/** 업로드 한 건의 대조 결과를 모든 페이지에 걸쳐 불러옵니다. */
async function fetchBatch(
  eventId: number,
  batchId: number,
  onProgress: (loadedRows: number) => void,
): Promise<LoadedBatch> {
  const first = await getReviewImportDetail(eventId, batchId, 0);
  const totalPages = Math.max(1, first.totalPages);
  const pages: ImportedReview[][] = Array.from({ length: totalPages }, () => []);
  let loadedRows = first.rows.length;

  pages[0] = first.rows;
  onProgress(loadedRows);

  for (let start = 1; start < totalPages; start += PAGE_FETCH_CONCURRENCY) {
    const indices = Array.from(
      { length: Math.min(PAGE_FETCH_CONCURRENCY, totalPages - start) },
      (_, offset) => start + offset,
    );
    const details = await fetchPages(eventId, batchId, indices);

    details.forEach((detail) => {
      pages[detail.page] = detail.rows;
      loadedRows += detail.rows.length;
    });
    onProgress(loadedRows);
  }

  return { batch: first.batch, pages };
}

function firstViewWithRows(rows: ImportedReview[]): ReviewImportView {
  return (
    VIEW_ORDER.find((key) => {
      const statuses = REVIEW_IMPORT_VIEWS.find((view) => view.key === key)?.statuses ?? [];
      return rows.some((row) => statuses.includes(row.status));
    }) ?? 'ready'
  );
}

type ReviewImportWorkspaceProps = {
  ref?: Ref<ReviewPreview>;
  eventId: number;
  readOnly: boolean;
  reviewTargets?: AdminReviewTarget[];
  onBusyChange: (busy: boolean) => void;
  onVerified: () => Promise<void>;
};

/**
 * 솔라스 서평 엑셀 대조 화면.
 * 대조 자료(업로드) → 상태별 결과 표(본문 전체 너비, 페이지 이동) → 상세 창(모달) 순서로,
 * 반영 가능한 서평은 여러 건을 한 번에, 확인이 필요한 서평은 도서를 선택해 한 건씩 반영합니다.
 */
function ReviewImportWorkspace({
  ref,
  eventId,
  readOnly,
  reviewTargets,
  onBusyChange,
  onVerified,
}: ReviewImportWorkspaceProps) {
  const [history, setHistory] = useState<ReviewImportHistory | null>(null);
  const [loaded, setLoaded] = useState<LoadedBatch | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [rowsProgress, setRowsProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [params, setParams] = useSearchParams();
  const requestedBatch = Number(params.get('reviewBatch')) || null;
  const [defaultView, setView] = useState<ReviewImportView>('ready');
  const view =
    REVIEW_IMPORT_VIEWS.find((item) => item.key === params.get('reviewView'))?.key ?? defaultView;
  const [keyword, setKeyword] = useState('');
  /** 상세 창에서 보고 있는 행. null이면 상세 창이 닫혀 있습니다. */
  const activeRowId =
    params.has('participantBookId') || params.get('tab') === 'manual'
      ? null
      : Number(params.get('reviewRow')) || null;
  const reviewParams = (rowId: number | null, selectedView = view, batchId = loaded?.batch.id) => {
    const next = new URLSearchParams(params);
    next.delete('tab');
    next.delete('participantBookId');
    next.set('reviewView', selectedView);
    if (batchId) next.set('reviewBatch', String(batchId));
    if (rowId) next.set('reviewRow', String(rowId));
    else next.delete('reviewRow');
    return next;
  };
  const reviewHref = (rowId: number | null, selectedView = view) => {
    const next = reviewParams(rowId, selectedView);
    next.set('eventId', String(eventId));
    return '/admin/reviews?' + next;
  };
  const setActiveRowId = (id: number | null) =>
    setParams(reviewParams(id), { replace: activeRowId !== null });
  /** 상세 창을 닫은 뒤 표에서 구분해 보여 줄 마지막으로 본 행 */
  const [recentRowId, setRecentRowId] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [sort, setSort] = useState<ReviewImportSort>(DEFAULT_REVIEW_IMPORT_SORT);
  const [autoNext, setAutoNext] = useState(readAutoNext);
  /** 작성 중인 검토 메모. 반영 실패로 상세가 다시 그려져도 이어서 씁니다. */
  const [draftNote, setDraftNote] = useState<{ rowId: number; text: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [earlyNotify, setEarlyNotify] = useState(true);
  // 관리자가 고쳐 저장한 보완 안내 문구(없는 경우는 처음 문구)
  const [guidanceTexts, setGuidanceTexts] = useState<SavedGuidanceTexts>({});
  const [guidanceError, setGuidanceError] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (readOnly) return;
    let active = true;
    getReviewGuidanceTemplates()
      .then((list) => {
        if (active) setGuidanceTexts(Object.fromEntries(list.map((item) => [item.key, item])));
      })
      .catch(() => {
        if (active) setGuidanceError(true);
      });
    return () => {
      active = false;
    };
  }, [readOnly]);

  const saveGuidance = async (key: string, template: string) => {
    const saved = await saveReviewGuidanceTemplate(key, template);
    setGuidanceError(false);
    setGuidanceTexts((previous) => ({ ...previous, [key]: saved }));
  };
  const resetGuidance = async (key: string) => {
    await resetReviewGuidanceTemplate(key);
    setGuidanceTexts((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([item]) => item !== key)),
    );
  };
  const loadedRef = useRef<LoadedBatch | null>(null);

  useEffect(() => {
    loadedRef.current = loaded;
  }, [loaded]);

  const showBatch = useCallback((result: LoadedBatch) => {
    loadedRef.current = result;
    setLoaded(result);
    setSelectedIds([]);
    setRecentRowId(null);
    setDraftNote(null);
    setKeyword('');
    setPage(0);
    setView(firstViewWithRows(result.pages.flat()));
  }, []);

  useEffect(() => {
    let active = true;

    if (requestedBatch && loadedRef.current?.batch.id === requestedBatch) return;
    getReviewImportHistory(eventId)
      .then(async (next) => {
        if (!active) return;
        setHistory(next);
        const latest = next.batches[0];

        if (!latest && !requestedBatch) return;
        const selectedBatch = requestedBatch ?? latest!.id;
        const rowCount = next.batches.find((item) => item.id === selectedBatch)?.rowCount ?? 0;

        setRowsProgress({ loaded: 0, total: rowCount });
        const result = await fetchBatch(eventId, selectedBatch, (loadedRows) => {
          if (active) setRowsProgress({ loaded: loadedRows, total: rowCount });
        });

        if (active) showBatch(result);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setFeedback({
            message: getApiErrorMessage(requestError, '업로드 내역을 불러오지 못했습니다.'),
            isError: true,
          });
        }
      })
      .finally(() => {
        if (active) {
          setHistoryLoading(false);
          setRowsProgress(null);
        }
      });

    return () => {
      active = false;
    };
  }, [eventId, requestedBatch, showBatch]);

  /** 한 번에 하나의 요청만 처리하고, 처리 중에는 페이지의 행사 선택·탭 전환을 막습니다. */
  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      onBusyChange(true);

      try {
        await action();
      } catch (requestError) {
        setFeedback({
          message: getApiErrorMessage(requestError, '요청을 처리하지 못했습니다.'),
          isError: true,
        });
      } finally {
        inFlight.current = false;
        setBusy(false);
        onBusyChange(false);
      }
    },
    [onBusyChange],
  );

  /** 반영 후 상태가 바뀔 수 있는 회원의 행이 들어 있는 페이지만 다시 불러옵니다. */
  const refreshMembers = useCallback(
    async (memberNos: (string | null)[] | null) => {
      const current = loadedRef.current;
      if (!current) return;

      const targets = memberNos === null ? null : new Set(memberNos.filter(Boolean));
      const pageIndices = current.pages.flatMap((pageRows, index) =>
        targets === null || pageRows.some((row) => row.memberNo && targets.has(row.memberNo))
          ? [index]
          : [],
      );

      if (pageIndices.length === 0) return;

      const details = await fetchPages(eventId, current.batch.id, pageIndices);
      const pages = [...current.pages];
      details.forEach((detail) => {
        pages[detail.page] = detail.rows;
      });
      const next = { batch: details[0]?.batch ?? current.batch, pages };
      loadedRef.current = next;
      setLoaded(next);
      // 이미 반영됐거나 더는 일괄 반영할 수 없는 행은 선택에서 뺍니다.
      const confirmable = new Set(
        pages
          .flat()
          .filter(isBulkConfirmableRow)
          .map((row) => row.id),
      );
      setSelectedIds((selected) => selected.filter((id) => confirmable.has(id)));
    },
    [eventId],
  );

  useImperativeHandle(
    ref,
    () => ({
      reload: (memberNo?: string) => refreshMembers(memberNo ? [memberNo] : null),
    }),
    [refreshMembers],
  );

  const rows = useMemo(() => loaded?.pages.flat() ?? [], [loaded]);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        REVIEW_IMPORT_VIEWS.map((item) => [
          item.key,
          rows.filter((row) => item.statuses.includes(row.status)).length,
        ]),
      ) as Record<ReviewImportView, number>,
    [rows],
  );
  const viewSort = sortForView(sort, view);
  // 불러온 대조 결과 중 첫 독서일지보다 먼저 저장되어 아직 안내하지 않은 서평
  const earlyRows = useMemo(
    () =>
      (loaded?.pages.flat() ?? []).filter(
        (row) => row.status === 'NO_CREDIT' && isEarlyReviewRow(row) && !row.rejection,
      ),
    [loaded],
  );
  const visibleRows = useMemo(
    () => filterRows(rows, view, keyword, sort),
    [keyword, rows, view, sort],
  );
  const currentPage = clampPage(page, visibleRows.length, pageSize);
  const pageRows = visibleRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const readyTotals = useMemo(() => sumReviewCredit(rows.filter(isBulkConfirmableRow)), [rows]);
  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.includes(row.id) && isBulkConfirmableRow(row)),
    [rows, selectedIds],
  );
  const selectedTotals = sumReviewCredit(selectedRows);
  const eligibleRows = useMemo(
    () => (view === 'ready' ? visibleRows.filter(isBulkConfirmableRow) : []),
    [view, visibleRows],
  );
  const selectedOnPage = pageRows.filter((row) => selectedIds.includes(row.id)).length;
  // 상세 창은 보기에서 빠진 행(방금 반영한 행)도 계속 보여 줄 수 있도록 전체 행에서 찾습니다.
  const activeRow =
    activeRowId === null ? null : (rows.find((row) => row.id === activeRowId) ?? null);
  const activeIndex = activeRow ? visibleRows.indexOf(activeRow) : -1;
  const hasDraft = !!draftNote && draftNote.rowId === activeRowId && !!draftNote.text.trim();
  const trackNote = useCallback(
    (text: string) =>
      setDraftNote((current) =>
        activeRowId === null || (current?.rowId === activeRowId && current.text === text)
          ? current
          : { rowId: activeRowId, text },
      ),
    [activeRowId],
  );

  // 검토 메모를 쓰는 중에 새로고침하거나 창을 닫으면 브라우저 확인 창을 띄웁니다.
  useEffect(() => {
    if (!hasDraft) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasDraft]);

  const canLeave = () => {
    if (!hasDraft) return true;
    if (!window.confirm(LEAVE_WITH_NOTE)) return false;
    setDraftNote(null);
    return true;
  };

  /** 상세 창에서 볼 행을 바꾸고, 표도 그 행이 있는 쪽으로 맞춥니다. */
  const showRow = (rowId: number, source = visibleRows) => {
    const index = source.findIndex((row) => row.id === rowId);
    if (index >= 0) setPage(Math.floor(index / pageSize));
    setActiveRowId(rowId);
    setRecentRowId(rowId);
  };

  const selectRow = (rowId: number) => {
    setFeedback(null);
    showRow(rowId);
  };

  const moveRow = (offset: -1 | 1) => {
    const next = visibleRows[activeIndex + offset];
    if (!next || busy || !canLeave()) return;
    setFeedback(null);
    showRow(next.id);
  };

  /** 상세 창을 닫고, 마지막으로 본 행의 상세 보기 버튼(없으면 표 위 보기 버튼)으로 초점을 돌립니다. */
  const closeDetail = () => {
    if (busy || !canLeave()) return;
    const rowId = activeRowId;
    setActiveRowId(null);
    setDraftNote(null);
    window.requestAnimationFrame(() => {
      const target =
        (rowId !== null && document.getElementById(`review-import-row-${rowId}`)) ||
        document.querySelector<HTMLElement>(
          '.admin-review-import .admin-segmented [aria-pressed="true"]',
        );
      target?.focus();
    });
  };

  const changeView = (next: ReviewImportView) => {
    setParams(reviewParams(null, next));
    setRecentRowId(null);
    setSelectedIds([]);
    setPage(0);
  };

  const openBatch = (batchId: number) =>
    void run(async () => {
      setFeedback(null);
      const total = history?.batches.find((batch) => batch.id === batchId)?.rowCount ?? 0;
      setRowsProgress({ loaded: 0, total });

      try {
        const result = await fetchBatch(eventId, batchId, (loadedRows) =>
          setRowsProgress({ loaded: loadedRows, total }),
        );
        showBatch(result);
        setParams(reviewParams(null, firstViewWithRows(result.pages.flat()), result.batch.id));
      } finally {
        setRowsProgress(null);
      }
    });

  const changeHistoryPage = (page: number) =>
    void run(async () => {
      setHistory(await getReviewImportHistory(eventId, page));
    });

  const upload = async (file: File) => {
    let uploaded = false;

    await run(async () => {
      setFeedback(null);
      const batch = await uploadReviewExcel(eventId, file);
      uploaded = true;
      setRowsProgress({ loaded: 0, total: batch.rowCount });

      try {
        const [nextHistory, result] = await Promise.all([
          getReviewImportHistory(eventId),
          fetchBatch(eventId, batch.id, (loadedRows) =>
            setRowsProgress({ loaded: loadedRows, total: batch.rowCount }),
          ),
        ]);
        setHistory(nextHistory);
        showBatch(result);
        setParams(reviewParams(null, firstViewWithRows(result.pages.flat()), result.batch.id));
      } finally {
        setRowsProgress(null);
      }

      setFeedback({
        message: `${batch.rowCount.toLocaleString('ko-KR')}행을 올려 대조했습니다. 아직 거리는 반영되지 않았습니다.`,
        isError: false,
      });
    });

    return uploaded;
  };

  /** 대조 결과와 서평 확인 대기 목록을 함께 갱신합니다. 실패해도 이미 처리된 반영은 유지됩니다. */
  const refreshAfterCredit = async (memberNos: (string | null)[]) => {
    const results = await Promise.allSettled([refreshMembers(memberNos), onVerified()]);

    if (results.some((result) => result.status === 'rejected')) {
      setFeedback({
        message:
          '반영은 완료했지만 목록을 새로 불러오지 못했습니다. 대조 자료를 다시 선택해 주세요.',
        isError: true,
      });
      return false;
    }
    return true;
  };

  /**
   * 한 건 반영. 서버에서 성공한 뒤에만 목록·건수를 새로 불러오고, 자동 이동이 켜져 있으면 같은 보기·검색
   * 조건의 다음 대상으로 옮깁니다(남은 대상이 없으면 상세 창을 닫습니다). 실패하면 현재 대상과 메모를 둡니다.
   */
  const confirmOne = (row: ImportedReview, request: ReviewConfirmation) => {
    const current = loadedRef.current;
    if (!current) return Promise.resolve();

    const beforeIds = visibleRows.map((item) => item.id);
    const bookTitle =
      row.candidates.find((item) => item.participantBookId === request.participantBookId)
        ?.bookTitle ?? row.bookTitle;

    return run(async () => {
      setFeedback(null);
      let message: string;

      try {
        const result = await confirmImportedReview(eventId, current.batch.id, row.id, request);
        message = result.alreadyApplied
          ? `엑셀 ${row.sourceRow}행은 이미 반영한 서평입니다. 거리를 더하지 않았습니다.`
          : result.creditedDistanceMeter === 0
            ? `${row.memberName} 님의 “${bookTitle}” 서평을 먼저 확인했습니다. 일지 승인 시 거리가 반영됩니다.`
            : `${row.memberName} 님의 “${bookTitle}”에 ${formatPages(result.creditedPages)}(${formatMeters(result.creditedDistanceMeter)})을 반영했습니다.`;
      } catch (requestError) {
        if (
          requestError instanceof ApiError &&
          REFRESH_ON_ERROR_CODES.includes(requestError.code ?? '')
        ) {
          await refreshMembers([row.memberNo]).catch(() => undefined);
        }
        throw requestError;
      }

      setDraftNote(null);
      setSelectedIds((selected) => selected.filter((id) => id !== row.id));
      // 목록을 새로 받지 못하면 다음 대상을 정할 수 없으므로 이 행에 머뭅니다.
      if (!(await refreshAfterCredit([row.memberNo]))) return;

      if (!autoNext) {
        setFeedback({ message, isError: false });
        return;
      }
      const fresh = filterRows(loadedRef.current?.pages.flat() ?? [], view, keyword, sort);
      const nextId = nextCandidateId(
        beforeIds,
        row.id,
        fresh.map((item) => item.id),
      );
      if (nextId === null) {
        setFeedback({ message: `${message} 이 보기에 남은 대상이 없습니다.`, isError: false });
        setActiveRowId(null);
        window.requestAnimationFrame(() =>
          document
            .querySelector<HTMLElement>(
              '.admin-review-import .admin-segmented [aria-pressed="true"]',
            )
            ?.focus(),
        );
        return;
      }
      setFeedback({ message: `${message} 다음 대상입니다.`, isError: false });
      showRow(nextId, fresh);
    });
  };

  /**
   * 미승인(사유 안내) 또는 보완 안내. 미승인한 행은 미승인 보기로 옮겨 가고, 보완 안내한 행은 지금 보기에 남습니다.
   * 자동 이동이 켜져 있으면 지금 보기의 다음 대상을 엽니다.
   */
  const rejectOne = (
    row: ImportedReview,
    reason: string,
    participantBookId: number | null,
    notify: boolean,
    guidance = false,
  ) => {
    const current = loadedRef.current;
    if (!current) return Promise.resolve();
    const beforeIds = visibleRows.map((item) => item.id);

    return run(async () => {
      setFeedback(null);
      let mailNote = '';
      try {
        const rejection = await rejectImportedReview(
          eventId,
          current.batch.id,
          row.id,
          reason,
          participantBookId,
          guidance,
        );
        if (notify) {
          mailNote = await sendNoticeMail('REVIEW_REJECTION', rejection.id).then(
            () => ' 안내 메일도 보냅니다.',
            () =>
              ` 안내 메일은 요청하지 못했습니다. ${guidance ? '보완 안내' : '미승인'} 기록에서 다시 보내 주세요.`,
          );
        }
      } catch (requestError) {
        if (
          requestError instanceof ApiError &&
          REFRESH_ON_ERROR_CODES.includes(requestError.code ?? '')
        ) {
          await refreshMembers([row.memberNo]).catch(() => undefined);
        }
        throw requestError;
      }
      setDraftNote(null);
      setSelectedIds((selected) => selected.filter((id) => id !== row.id));
      if (!(await refreshAfterCredit([row.memberNo]))) return;

      const message = `${row.memberName ?? '참가자'} 님에게 엑셀 ${row.sourceRow}행 서평의 ${guidance ? '보완 안내를 보냈습니다' : '미승인 사유를 안내했습니다'}.${mailNote}`;
      const fresh = filterRows(loadedRef.current?.pages.flat() ?? [], view, keyword, sort);
      const nextId = autoNext
        ? nextCandidateId(
            beforeIds,
            row.id,
            fresh.map((item) => item.id),
          )
        : null;
      if (nextId === null) {
        setFeedback({ message, isError: false });
        return;
      }
      setFeedback({ message: `${message} 다음 대상입니다.`, isError: false });
      showRow(nextId, fresh);
    });
  };

  /** 첫 독서일지보다 먼저 저장된 서평(아직 안내하지 않은 행)에 경우별 초안으로 보완 안내를 한 번에 보냅니다. */
  const guideEarlyRows = (targets: ImportedReview[], notify: boolean) => {
    if (targets.length === 0) return;
    if (
      !window.confirm(
        `첫 독서일지보다 먼저 저장된 서평 ${targets.length}건에 보완 안내를 보냅니다.${notify ? ' 안내 메일도 함께 보냅니다.' : ''} 계속할까요?`,
      )
    )
      return;
    const current = loadedRef.current;
    if (!current) return;
    void run(async () => {
      setFeedback(null);
      let sent = 0;
      let mailFailed = 0;
      const failed: string[] = [];
      for (const row of targets) {
        try {
          const record = await rejectImportedReview(
            eventId,
            current.batch.id,
            row.id,
            suggestGuidance(row, guidanceTexts),
            row.noticeBookId ?? null,
            true,
          );
          sent += 1;
          if (notify)
            await sendNoticeMail('REVIEW_REJECTION', record.id).catch(() => {
              mailFailed += 1;
            });
        } catch {
          failed.push(`${row.sourceRow}행`);
        }
      }
      if (!(await refreshAfterCredit(targets.map((row) => row.memberNo)))) return;
      setFeedback({
        message:
          `보완 안내 ${sent}건을 보냈습니다.` +
          (mailFailed > 0 ? ` 메일 ${mailFailed}건은 요청하지 못했습니다.` : '') +
          (failed.length > 0 ? ` ${failed.join(', ')}은 보내지 못했습니다.` : ''),
        isError: failed.length > 0,
      });
    });
  };

  const cancelRejection = (row: ImportedReview) => {
    const rejection = row.rejection;
    if (!rejection) return Promise.resolve();
    return run(async () => {
      setFeedback(null);
      await cancelReviewRejection(rejection.id);
      if (!(await refreshAfterCredit([row.memberNo]))) return;
      setFeedback({
        message: `엑셀 ${row.sourceRow}행의 ${rejection.guidance ? '보완 안내' : '미승인'}를 취소했습니다. 참가자 안내에서도 사라집니다.`,
        isError: false,
      });
    });
  };

  const confirmBulk = () => {
    const current = loadedRef.current;
    const targets = selectedRows;
    if (!current || targets.length === 0) return;

    void run(async () => {
      setFeedback(null);
      setBulkProgress({ done: 0, total: targets.length });
      let creditedCount = 0;
      let creditedPages = 0;
      let creditedMeters = 0;
      let alreadyApplied = 0;
      let zeroCreditCount = 0;
      const failures: string[] = [];
      const verifiedBooks = new Set<number>();

      try {
        for (const [index, row] of targets.entries()) {
          const candidate = getDefaultCandidate(row);

          if (candidate && verifiedBooks.has(candidate.participantBookId)) {
            alreadyApplied += 1;
          } else if (candidate) {
            try {
              const result = await confirmImportedReview(eventId, current.batch.id, row.id, {
                participantBookId: candidate.participantBookId,
                expectedApprovedPages: candidate.approvedPages,
                expectedUncreditedPages: candidate.uncreditedPages,
                expectedPendingLogCount: candidate.pendingLogCount,
                expectedPendingReadPages: candidate.pendingReadPages,
                note: '',
              });

              verifiedBooks.add(result.participantBookId);
              if (result.alreadyApplied) {
                alreadyApplied += 1;
              } else {
                creditedCount += 1;
                if (result.creditedDistanceMeter === 0) zeroCreditCount += 1;
                creditedPages += result.creditedPages;
                creditedMeters += result.creditedDistanceMeter;
              }
            } catch (requestError) {
              failures.push(
                `엑셀 ${row.sourceRow}행 ${getApiErrorMessage(requestError, '반영하지 못했습니다.')}`,
              );
            }
          }

          setBulkProgress({ done: index + 1, total: targets.length });
        }
      } finally {
        setBulkOpen(false);
        setBulkProgress(null);
        setSelectedIds([]);
      }

      const parts = [
        zeroCreditCount > 0 && creditedMeters === 0
          ? `서평 ${zeroCreditCount}건 먼저 확인 · 지금 반영 0m`
          : `${creditedCount}건 반영 (${formatPages(creditedPages)} · ${formatMeters(creditedMeters)})`,
      ];
      if (zeroCreditCount > 0)
        parts.push(
          creditedMeters === 0
            ? '일지 승인 시 거리 반영'
            : `서평 먼저 확인 ${zeroCreditCount}건 · 일지 승인 시 거리 반영`,
        );
      if (alreadyApplied > 0) parts.push(`이미 반영된 ${alreadyApplied}건은 건너뜀`);
      if (failures.length > 0) parts.push(`실패 ${failures.length}건: ${failures.join(' / ')}`);
      setFeedback({ message: parts.join(' · '), isError: failures.length > 0 });

      await refreshAfterCredit(targets.map((row) => row.memberNo));
    });
  };

  /** 보기가 비었을 때 다음에 처리할 보기로 바로 이동할 수 있게 안내합니다. */
  const emptyState: { message: string; action?: { label: string; onClick: () => void } } =
    keyword.trim()
      ? {
          message: '조건에 맞는 행이 없습니다.',
          action: { label: '검색어 지우기', onClick: () => setKeyword('') },
        }
      : view === 'ready' && counts.review > 0
        ? {
            message: '바로 반영할 수 있는 서평을 모두 처리했습니다.',
            action: {
              label: `확인 필요 ${counts.review}건 보기`,
              onClick: () => changeView('review'),
            },
          }
        : view === 'review' && counts.ready > 0
          ? {
              message: '확인이 필요한 서평이 없습니다.',
              action: {
                label: `반영 가능 ${counts.ready}건 보기`,
                onClick: () => changeView('ready'),
              },
            }
          : (view === 'ready' || view === 'review') && counts.done > 0
            ? {
                message:
                  '이 자료에서 반영할 서평을 모두 처리했습니다. 엑셀에 없는 서평은 개별 확인 탭에서 확인합니다.',
                action: {
                  label: `처리 완료 ${counts.done}건 보기`,
                  onClick: () => changeView('done'),
                },
              }
            : { message: EMPTY_MESSAGES[view] };

  return (
    <section
      className="admin-review-import"
      aria-label="솔라스 서평 엑셀 대조"
      aria-busy={busy || historyLoading || rowsProgress !== null}
    >
      <ReviewImportSource
        history={history}
        batch={loaded?.batch ?? null}
        isLoading={historyLoading && !history}
        busy={busy || rowsProgress !== null}
        readOnly={readOnly}
        onSelectBatch={openBatch}
        onHistoryPage={changeHistoryPage}
        onUpload={upload}
        onInvalidFile={(message) => setFeedback({ message, isError: true })}
      />

      {feedback && (
        <p
          className={`admin-feedback admin-review-import__feedback${feedback.isError ? ' admin-feedback--error' : ''}`}
          role={feedback.isError ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}

      {rowsProgress && (
        <p className="admin-review-import__loading" role="status">
          대조 결과를 불러오는 중입니다
          {rowsProgress.total > 0 &&
            ` (${rowsProgress.loaded.toLocaleString('ko-KR')} / ${rowsProgress.total.toLocaleString('ko-KR')}행)`}
        </p>
      )}

      {loaded && !rowsProgress && (
        <>
          <div className="admin-review-import__toolbar">
            <div className="admin-segmented" role="group" aria-label="대조 결과 보기">
              {REVIEW_IMPORT_VIEWS.map((item) => (
                <AdminActionLink
                  key={item.key}
                  href={reviewHref(null, item.key)}
                  aria-pressed={view === item.key}
                  disabled={busy}
                  onActivate={() => changeView(item.key)}
                >
                  {item.label}
                  <b
                    className={
                      item.key === 'review' && counts.review > 0 ? 'is-warning' : undefined
                    }
                  >
                    {counts[item.key].toLocaleString('ko-KR')}
                  </b>
                </AdminActionLink>
              ))}
            </div>
            <input
              type="search"
              className="admin-review-import__search"
              value={keyword}
              aria-label="대조 결과 검색"
              placeholder="엑셀 행, 작성자, 회원번호, 도서명"
              onChange={(event) => {
                setKeyword(event.target.value);
                setPage(0);
              }}
            />
          </div>

          <p className="admin-review-import__description">
            {VIEW_DESCRIPTIONS[view]}
            {view === 'ready' && counts.ready > 0 && (
              <>
                {' '}
                모두 반영하면{' '}
                <strong>
                  {formatPages(readyTotals.pages)} · {formatMeters(readyTotals.meters)}
                </strong>
                가 지금 추가됩니다.
                {readyTotals.pendingMeters > 0 &&
                  ` 검토 대기 일지가 모두 승인되면 ${formatMeters(readyTotals.pendingMeters)}가 추가됩니다.`}
              </>
            )}
          </p>

          {view === 'blocked' && !readOnly && (
            <div className="admin-review-import__guide-tools">
              {guidanceError && (
                <span role="alert">저장한 안내 문구를 불러오지 못해 처음 문구로 채웁니다.</span>
              )}
              <button
                type="button"
                className="admin-button"
                aria-expanded={templatesOpen}
                onClick={() => setTemplatesOpen((open) => !open)}
              >
                보완 안내 문구 관리
              </button>
            </div>
          )}
          {view === 'blocked' && !readOnly && templatesOpen && (
            <ReviewGuidanceTemplates
              saved={guidanceTexts}
              busy={busy}
              onSave={saveGuidance}
              onReset={resetGuidance}
              onClose={() => setTemplatesOpen(false)}
            />
          )}
          {view === 'blocked' && earlyRows.length > 0 && !readOnly && (
            <div className="admin-review-import__guide" aria-label="일괄 보완 안내">
              <p>
                <strong>
                  첫 독서일지보다 먼저 저장된 서평 {earlyRows.length.toLocaleString('ko-KR')}건
                </strong>
                <span>미승인하지 않고, 서평을 다시 저장해 달라는 보완 안내만 보냅니다.</span>
              </p>
              <NoticeMailToggle
                checked={earlyNotify}
                disabled={busy}
                onChange={setEarlyNotify}
                preview={() =>
                  previewNoticeMail('REVIEW_REJECTION', null, {
                    message: suggestGuidance(earlyRows[0], guidanceTexts),
                    guidance: true,
                    reviewRowId: earlyRows[0].id,
                  })
                }
              />
              <button
                type="button"
                className="admin-button admin-button--primary"
                disabled={busy}
                onClick={() => guideEarlyRows(earlyRows, earlyNotify)}
              >
                일괄 보완 안내
              </button>
            </div>
          )}

          {visibleRows.length === 0 ? (
            <div className="admin-review-import__empty">
              <p>{emptyState.message}</p>
              {emptyState.action && (
                <button
                  type="button"
                  className="admin-button"
                  disabled={busy}
                  onClick={emptyState.action.onClick}
                >
                  {emptyState.action.label}
                </button>
              )}
            </div>
          ) : (
            <div className="admin-review-import__list admin-review-import__list--full">
              <ReviewImportTable
                view={view}
                rows={pageRows}
                activeRowId={recentRowId}
                selectedIds={selectedIds}
                busy={busy}
                readOnly={readOnly}
                emptyMessage={keyword.trim() ? '조건에 맞는 행이 없습니다.' : EMPTY_MESSAGES[view]}
                sort={viewSort}
                onSort={(column) => {
                  setSort(nextSort(viewSort, column));
                  setPage(0);
                }}
                rowHref={reviewHref}
                onSelectRow={selectRow}
                onToggleRow={(rowId, checked) =>
                  setSelectedIds((current) =>
                    checked
                      ? [...new Set([...current, rowId])]
                      : current.filter((id) => id !== rowId),
                  )
                }
                onToggleAll={(checked) => {
                  const ids = pageRows.filter(isBulkConfirmableRow).map((row) => row.id);
                  setSelectedIds((current) =>
                    checked
                      ? [...new Set([...current, ...ids])]
                      : current.filter((id) => !ids.includes(id)),
                  );
                }}
              />
              {view === 'ready' && selectedRows.length > 0 && (
                <div className="admin-review-import__bulk" aria-label="선택한 서평">
                  <p>
                    <strong>{selectedRows.length.toLocaleString('ko-KR')}건 선택</strong>
                    {selectedRows.length > selectedOnPage && (
                      <small>
                        이 쪽 {selectedOnPage.toLocaleString('ko-KR')}건 · 다른 쪽{' '}
                        {(selectedRows.length - selectedOnPage).toLocaleString('ko-KR')}건
                      </small>
                    )}
                    <span>
                      {formatPages(selectedTotals.pages)} · {formatMeters(selectedTotals.meters)}
                      {selectedTotals.pendingMeters > 0 &&
                        ` · 대기 일지 승인 시 ${formatMeters(selectedTotals.pendingMeters)} 추가`}
                    </span>
                  </p>
                  {selectedRows.length < eligibleRows.length && (
                    <button
                      type="button"
                      className="admin-review-import__bulk-clear"
                      disabled={busy}
                      onClick={() => setSelectedIds(eligibleRows.map((row) => row.id))}
                    >
                      반영 가능 전체 {eligibleRows.length.toLocaleString('ko-KR')}건 선택
                    </button>
                  )}
                  <button
                    type="button"
                    className="admin-review-import__bulk-clear"
                    disabled={busy}
                    onClick={() => setSelectedIds([])}
                  >
                    선택 해제
                  </button>
                  <button
                    type="button"
                    className="admin-review-import__bulk-submit"
                    disabled={busy || readOnly}
                    onClick={() => setBulkOpen(true)}
                  >
                    선택한 {selectedRows.length.toLocaleString('ko-KR')}건{' '}
                    {selectedTotals.meters === 0 ? '먼저 확인' : '반영'}
                  </button>
                </div>
              )}
              <TablePagination
                total={visibleRows.length}
                page={currentPage}
                pageSize={pageSize}
                busy={busy}
                label="대조 결과 페이지"
                onPage={setPage}
                onPageSize={(size) => {
                  setPageSize(size);
                  setPage(0);
                }}
              />
            </div>
          )}
        </>
      )}

      {activeRow && (
        <ReviewImportDetailDialog busy={busy} onRequestClose={closeDetail}>
          <ReviewImportDetailPanel
            key={`${activeRow.id}-${activeRow.status}-${activeRow.candidates
              .map(
                (candidate) =>
                  `${candidate.participantBookId}:${candidate.approvedPages}:${candidate.uncreditedPages}:${candidate.pendingLogCount}:${candidate.pendingReadPages}`,
              )
              .join(',')}`}
            row={activeRow}
            verifiedBook={reviewTargets?.find(
              (target) => target.participantBookId === activeRow.verification?.participantBookId,
            )}
            eventId={eventId}
            position={activeIndex >= 0 ? activeIndex + 1 : null}
            total={visibleRows.length}
            busy={busy}
            readOnly={readOnly}
            feedback={feedback}
            autoNext={
              activeIndex >= 0 && (isConfirmableRow(activeRow) || canRejectRow(activeRow))
                ? {
                    checked: autoNext,
                    onChange: (checked) => {
                      setAutoNext(checked);
                      try {
                        localStorage.setItem(AUTO_NEXT_KEY, String(checked));
                      } catch {
                        /* 저장하지 못해도 이번 화면에서는 그대로 동작합니다. */
                      }
                    },
                  }
                : undefined
            }
            initialNote={draftNote?.rowId === activeRow.id ? draftNote.text : ''}
            onNoteChange={trackNote}
            links={{
              previous: activeIndex > 0 ? reviewHref(visibleRows[activeIndex - 1].id) : undefined,
              next:
                activeIndex >= 0 && activeIndex < visibleRows.length - 1
                  ? reviewHref(visibleRows[activeIndex + 1].id)
                  : undefined,
              close: reviewHref(null),
            }}
            onMove={moveRow}
            onClose={closeDetail}
            onConfirm={confirmOne}
            onReject={rejectOne}
            onCancelRejection={cancelRejection}
            guidance={
              readOnly
                ? undefined
                : { saved: guidanceTexts, onSave: saveGuidance, onReset: resetGuidance }
            }
          />
        </ReviewImportDetailDialog>
      )}

      {bulkOpen && (
        <ReviewImportBulkDialog
          rows={selectedRows}
          progress={bulkProgress}
          onCancel={() => setBulkOpen(false)}
          onConfirm={confirmBulk}
        />
      )}
    </section>
  );
}

export default ReviewImportWorkspace;
