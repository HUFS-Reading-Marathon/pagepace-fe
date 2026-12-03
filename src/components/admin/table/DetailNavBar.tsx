import './detail-nav.css';
import AdminActionLink from './AdminActionLink';

type Props = {
  /** 이전·다음 버튼 이름 (예: "일지", "서평") */
  noun: string;
  position: { index: number; total: number } | null;
  busy?: boolean;
  links?: { back: string; previous?: string; next?: string };
  onBack: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
};

/** 관리자 상세 화면 상단: 목록으로, 현재 위치, 이전·다음 이동 */
export default function DetailNavBar({
  noun,
  position,
  busy = false,
  links,
  onBack,
  onPrevious,
  onNext,
}: Props) {
  const action = (label: string, activate?: () => void, href?: string) =>
    links ? (
      <AdminActionLink
        className="admin-button"
        href={href ?? '?'}
        disabled={busy || !activate || !href}
        onActivate={() => activate?.()}
      >
        {label}
      </AdminActionLink>
    ) : (
      <button
        className="admin-button"
        type="button"
        disabled={busy || !activate}
        onClick={activate}
      >
        {label}
      </button>
    );
  return (
    <nav className="detail-nav" aria-label={`${noun} 이동`}>
      {action('← 목록으로', onBack, links?.back)}
      <div className="detail-nav__step">
        {position && (
          <span className="detail-nav__position">
            {(position.index + 1).toLocaleString()} / {position.total.toLocaleString()}
          </span>
        )}
        {action('이전 ' + noun, onPrevious, links?.previous)}
        {action('다음 ' + noun, onNext, links?.next)}
      </div>
    </nav>
  );
}
