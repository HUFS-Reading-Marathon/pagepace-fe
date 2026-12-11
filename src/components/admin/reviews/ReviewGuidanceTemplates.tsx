import { useState } from 'react';
import { getApiErrorMessage } from '../../../api/apiClient';
import {
  GUIDANCE_TOKENS,
  REVIEW_GUIDANCE_CASES,
  type SavedGuidanceTexts,
  guidanceTemplate,
} from '../../../types/adminReviewImport';
import { formatKoDateTime24 } from '../../../utils/date';

function withoutKey(drafts: Record<string, string>, key: string) {
  return Object.fromEntries(Object.entries(drafts).filter(([item]) => item !== key));
}

type ReviewGuidanceTemplatesProps = {
  saved: SavedGuidanceTexts;
  busy: boolean;
  onSave: (key: string, text: string) => Promise<void>;
  onReset: (key: string) => Promise<void>;
  onClose: () => void;
};

/**
 * 경우별 보완 안내 문구 관리. 고쳐 저장하면 이후 안내(상세 작성란·일괄 안내)부터 저장한 문구로 채워지고,
 * 처음 문구로 되돌릴 수 있습니다. 이미 보낸 안내는 바뀌지 않습니다.
 */
function ReviewGuidanceTemplates({
  saved,
  busy,
  onSave,
  onReset,
  onClose,
}: ReviewGuidanceTemplatesProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [working, setWorking] = useState<string | null>(null);
  const [message, setMessage] = useState<{ key: string; text: string; isError: boolean } | null>(
    null,
  );

  const run = async (key: string, action: () => Promise<void>, done: string) => {
    setWorking(key);
    setMessage(null);
    try {
      await action();
      setDrafts((previous) => withoutKey(previous, key));
      setMessage({ key, text: done, isError: false });
    } catch (error) {
      setMessage({
        key,
        text: getApiErrorMessage(error, '문구를 저장하지 못했습니다.'),
        isError: true,
      });
    } finally {
      setWorking(null);
    }
  };

  return (
    <section className="admin-guidance-templates" aria-labelledby="guidanceTemplatesTitle">
      <header>
        <h3 id="guidanceTemplatesTitle">보완 안내 문구 관리</h3>
        <button type="button" className="admin-button" onClick={onClose}>
          닫기
        </button>
      </header>
      <p className="admin-guidance-templates__help">
        고쳐 저장하면 이후 보내는 안내부터 저장한 문구로 채워집니다. 이미 보낸 안내는 바뀌지
        않습니다. <code>{GUIDANCE_TOKENS.firstLog}</code>, <code>{GUIDANCE_TOKENS.length}</code>는
        보낼 때 참가자마다 실제 값(예: 11월 20일, 152)으로 바뀝니다.
      </p>
      <table className="admin-guidance-templates__table">
        <thead>
          <tr>
            <th scope="col">경우</th>
            <th scope="col">안내 문구</th>
          </tr>
        </thead>
        <tbody>
          {REVIEW_GUIDANCE_CASES.map((item) => {
            const current = guidanceTemplate(item.key, saved);
            const value = drafts[item.key] ?? current;
            const trimmed = value.trim();
            const record = saved[item.key];
            const disabled = busy || working !== null;
            return (
              <tr key={item.key}>
                <th scope="row">
                  <strong>{item.label}</strong>
                  <small>{item.condition}</small>
                </th>
                <td>
                  <textarea
                    aria-label={`${item.label} 안내 문구`}
                    rows={3}
                    maxLength={1000}
                    disabled={disabled}
                    value={value}
                    onChange={(event) =>
                      setDrafts((previous) => ({ ...previous, [item.key]: event.target.value }))
                    }
                  />
                  <div className="admin-guidance-templates__row">
                    <span>
                      {record
                        ? `저장한 문구 · ${record.updatedBy} · ${formatKoDateTime24(record.updatedAt)}`
                        : '처음 문구'}
                    </span>
                    {message?.key === item.key && (
                      <small
                        className={message.isError ? 'is-error' : undefined}
                        role={message.isError ? 'alert' : 'status'}
                      >
                        {message.text}
                      </small>
                    )}
                    {record && (
                      <button
                        type="button"
                        className="admin-button"
                        disabled={disabled}
                        onClick={() =>
                          void run(item.key, () => onReset(item.key), '처음 문구로 되돌렸습니다.')
                        }
                      >
                        처음 문구로
                      </button>
                    )}
                    <button
                      type="button"
                      className="admin-button admin-button--primary"
                      disabled={disabled || !trimmed || trimmed === current.trim()}
                      aria-busy={working === item.key}
                      onClick={() =>
                        void run(
                          item.key,
                          () => onSave(item.key, trimmed),
                          '저장했습니다. 이후 안내부터 이 문구로 채워집니다.',
                        )
                      }
                    >
                      저장
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export default ReviewGuidanceTemplates;
