import type { CourseRow } from '../../pages/main/mainPageContent';

type CourseBenefitTableProps = {
  courses: CourseRow[];
};

/** 코스 및 혜택 표 */
function CourseBenefitTable({ courses }: CourseBenefitTableProps) {
  return (
    <div className="table-scroll">
      <table className="program-table">
        <caption className="sr-only">독서마라톤 코스 및 혜택 표</caption>
        <thead>
          <tr>
            <th scope="col">코스명</th>
            <th scope="col">목표 거리</th>
            <th scope="col">목표 페이지</th>
            <th scope="col">
              독서권수
              <br />
              <small>300쪽 기준</small>
            </th>
            <th scope="col">
              평균 1개월
              <br />
              독서량
            </th>
            <th scope="col">상금 또는 문화상품권</th>
            <th scope="col">추가대출</th>
            <th scope="col">인원</th>
          </tr>
        </thead>
        <tbody>
          {courses.map((course) => (
            <tr key={course.name}>
              <th scope="row">{course.name}</th>
              {/* data-label은 모바일에서 표를 코스별 카드로 보여 줄 때 항목 이름으로 씁니다. */}
              <td data-label="목표 거리">{course.distance}</td>
              <td data-label="목표 페이지">{course.pages}</td>
              <td data-label="독서권수(300쪽)">{course.books}</td>
              <td data-label="월평균 독서량">{course.monthly}</td>
              <td data-label="상금 또는 문화상품권" className="program-table__reward">
                {course.reward}
              </td>
              <td data-label="추가대출">{course.loan}</td>
              <td data-label="인원">{course.people}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default CourseBenefitTable;
