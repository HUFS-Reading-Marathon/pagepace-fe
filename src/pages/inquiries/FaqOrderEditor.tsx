import { useEffect, useRef, useState } from 'react';
import { ApiError, getApiErrorMessage } from '../../api/apiClient';
import { loadFaqsForOrdering, saveFaqOrder, type Inquiry } from '../../api/inquiryApi';
import ContentSkeleton from '../../components/layout/ContentSkeleton';

export default function FaqOrderEditor({
  onCancel,
  onSaved,
}: {
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [items, setItems] = useState<Inquiry[] | null>(null);
  const [original, setOriginal] = useState<number[]>([]);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const saving = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    let current = true;
    loadFaqsForOrdering()
      .then((rows) => {
        if (!current) return;
        setItems(rows);
        setOriginal(rows.map((row) => row.id));
      })
      .catch((err) => {
        if (current) setError(getApiErrorMessage(err, 'FAQ 목록을 불러오지 못했습니다.'));
      });
    return () => {
      current = false;
    };
  }, [reload]);

  function refresh() {
    setError('');
    setStale(false);
    setItems(null);
    setAnnouncement('');
    setReload((value) => value + 1);
  }

  function move(index: number, offset: -1 | 1) {
    const next = index + offset;
    if (!items || next < 0 || next >= items.length || saving.current || stale) return;
    const updated = [...items];
    [updated[index], updated[next]] = [updated[next], updated[index]];
    setItems(updated);
    setAnnouncement(`${items[index].title} 질문이 ${next + 1}번으로 이동했습니다.`);
  }

  const dirty = items?.some((item, i) => item.id !== original[i]);
  async function save() {
    if (!items || !dirty || saving.current || stale) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      await saveFaqOrder(
        original,
        items.map((item) => item.id),
      );
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setStale(true);
        setError(
          '다른 관리자가 FAQ 목록을 변경했습니다. 최신 목록을 불러온 뒤 순서를 다시 정해 주세요.',
        );
      } else {
        setError(getApiErrorMessage(err, '순서를 저장하지 못했습니다.'));
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="qa-faq-order" aria-labelledby="faq-order-title">
      <div className="qa-faq-order__header">
        <div>
          <h2 id="faq-order-title" tabIndex={-1} ref={heading}>
            FAQ 순서 변경
          </h2>
          <p>공개·비공개 질문 전체를 표시합니다. 학생에게는 공개 질문만 이 순서대로 보입니다.</p>
        </div>
        <div className="qa-faq-order__actions">
          <button type="button" className="admin-button" disabled={busy} onClick={onCancel}>
            취소
          </button>
          <button
            type="button"
            className="admin-button admin-button--primary"
            disabled={!dirty || busy || stale}
            onClick={() => void save()}
          >
            {busy ? '저장 중…' : '순서 저장'}
          </button>
        </div>
      </div>
      {error && (
        <p className="qa-load-error" role="alert">
          {error}
          {(!items || stale) && (
            <button type="button" className="qa-retry" onClick={refresh}>
              다시 불러오기
            </button>
          )}
        </p>
      )}
      {!items && !error && (
        <ContentSkeleton variant="table" label="FAQ 목록을 불러오는 중입니다." />
      )}
      {items && (
        <table className="roster-table qa-admin-table qa-faq-order__table">
          <caption className="sr-only">전체 FAQ 표시 순서</caption>
          <thead>
            <tr>
              <th scope="col" className="qa-number">
                순번
              </th>
              <th scope="col">질문</th>
              <th scope="col" className="qa-visible">
                공개 여부
              </th>
              <th scope="col" className="qa-manage">
                순서 이동
              </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="roster-empty">
                  등록된 자주 묻는 질문이 없습니다.
                </td>
              </tr>
            )}
            {items.map((item, i) => (
              <tr key={item.id}>
                <td className="qa-number">{i + 1}</td>
                <td>{item.title}</td>
                <td>{item.publicEntry ? '공개' : '비공개'}</td>
                <td>
                  <div className="qa-faq-order__moves">
                    {([-1, 1] as const).map((offset) => {
                      const label = offset === -1 ? '위로' : '아래로';
                      return (
                        <button
                          key={offset}
                          type="button"
                          className="qa-faq-order__move"
                          aria-label={`${item.title} ${label}`}
                          title={label}
                          aria-disabled={
                            busy || stale || i + offset < 0 || i + offset >= items.length
                          }
                          onClick={() => move(i, offset)}
                        >
                          <svg
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                            style={offset === 1 ? { transform: 'rotate(180deg)' } : undefined}
                          >
                            <path d="m4 8 4-4 4 4M8 4v9" />
                          </svg>
                        </button>
                      );
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <span className="sr-only" role="status">
        {announcement}
      </span>
    </section>
  );
}
