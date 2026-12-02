import { ABOUT_SUMMARY, aboutHighlights } from './aboutContent';

const SIXTH_ROUND_OVERVIEW = [
  {
    label: '참가대상',
    text: '글로벌캠퍼스 구성원 누구나(학부생, 대학원생, 교수, 직원 등)',
    note: '※ 상금 및 문화상품권은 학부생에 한하여 지급',
  },
  {
    label: '참여방법',
    text: '독서마라톤 홈페이지에서 참가 신청 후 독서, 독서일지 작성 및 서평 업로드',
  },
  {
    label: '운영코스',
    text: '단축코스(10,000m), 하프코스(21,100m), 풀코스(42,195m)',
  },
  {
    label: '참여혜택',
    text: '코스별 완주자에게 상금 또는 문화상품권 지급 및 도서 추가 대출 혜택 제공',
    note: '독서일지 1회 이상 작성자 대상 기념품 증정(선착순)',
  },
];

export default function EventAboutCard({
  roundNo,
  courseCount,
}: {
  roundNo?: number;
  courseCount: number;
}) {
  if (roundNo === 6) {
    return (
      <div className="summary-card" data-reveal>
        <div className="summary-head">
          <h2 id="aboutTitle">행사개요</h2>
        </div>
        <dl className="summary-list">
          {SIXTH_ROUND_OVERVIEW.map(({ label, text, note }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {text}
                {note && <small>{note}</small>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  return (
    <article className="official-card about-card" data-reveal>
      <h2 id="aboutTitle">행사개요</h2>
      <p>{ABOUT_SUMMARY}</p>

      <div className="about-highlight" aria-label="독서마라톤 핵심 수치">
        {aboutHighlights(courseCount).map(({ title, caption }) => (
          <div key={title}>
            <b>{title}</b>
            <span>{caption}</span>
          </div>
        ))}
      </div>
    </article>
  );
}
