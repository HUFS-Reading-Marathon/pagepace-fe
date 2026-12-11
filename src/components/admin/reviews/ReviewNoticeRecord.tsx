import type { ReviewRejection } from '../../../api/reviewRejectionApi';
import { formatKoDateTime24 } from '../../../utils/date';
import NoticeMailLine from '../mail/NoticeMailLine';

type Props = {
  record: ReviewRejection;
  busy?: boolean;
  /** 없으면 취소 버튼을 숨깁니다(마감된 행사 등). */
  onCancel?: () => void;
};

/**
 * 서평 미승인·보완 안내 처리 기록. 업무 기록처럼 항목별 표로 보여 주고,
 * 안내 메일 상태와 취소는 표 안에서 처리합니다.
 */
export default function ReviewNoticeRecord({ record, busy = false, onCancel }: Props) {
  const guidance = !!record.guidance;
  const kindLabel = guidance ? '보완 안내' : '미승인';

  return (
    <section
      className="admin-review-detail__section"
      aria-labelledby={`reviewNoticeRecord${record.id}`}
    >
      <h3 id={`reviewNoticeRecord${record.id}`}>{kindLabel} 기록</h3>
      <table className="admin-review-record">
        <tbody>
          <tr>
            <th scope="row">처리</th>
            <td>
              <span
                className={`admin-review-record__kind${guidance ? '' : ' admin-review-record__kind--rejected'}`}
              >
                {kindLabel}
              </span>
              {guidance ? ' · 대조 결과 유지, 거리 미반영' : ' · 거리 미반영'}
            </td>
          </tr>
          <tr>
            <th scope="row">{guidance ? '안내 내용' : '사유'}</th>
            <td className="admin-review-record__reason">{record.reason}</td>
          </tr>
          <tr>
            <th scope="row">처리자</th>
            <td>
              {record.rejectedBy} · {formatKoDateTime24(record.rejectedAt)}
            </td>
          </tr>
          <tr>
            <th scope="row">참가자 화면</th>
            <td>나의 현황 &gt; 서평 확인 결과 안내에 표시 중</td>
          </tr>
          <tr>
            <th scope="row">안내 메일</th>
            <td>
              <NoticeMailLine kind="REVIEW_REJECTION" targetId={record.id} />
            </td>
          </tr>
        </tbody>
      </table>
      {onCancel && (
        <div className="admin-review-record__actions">
          <button type="button" className="admin-button" disabled={busy} onClick={onCancel}>
            {kindLabel} 취소
          </button>
        </div>
      )}
    </section>
  );
}
