import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { isAdminRole, useAuth } from '../../auth';
import { getExternalLinkAttrs } from '../../utils/links';

type HeaderLink = {
  label: string;
  href: string;
  external?: boolean;
};

const TOPBAR_LINKS: HeaderLink[] = [
  { label: '도서관 홈', href: 'https://lib.hufs.ac.kr/global/', external: true },
  { label: '학교 홈페이지', href: 'https://www.hufs.ac.kr/', external: true },
];

// 행사안내 하위 메뉴도 기존 독립 페이지 경로를 사용합니다.
// 메인페이지의 #섹션 주소(/#about 등)는 기존 링크 호환을 위해 MainPage가 계속 처리합니다.
const EVENT_ITEMS: HeaderLink[] = [
  { label: '행사 소개', href: '/about' },
  { label: '코스 및 혜택', href: '/courses' },
  { label: '참여방법', href: '/guide' },
];

const NAV_ITEMS: HeaderLink[] = [
  { label: '공지사항', href: '/notices' },
  { label: '문의', href: '/inquiries' },
  { label: '대회 현황', href: '/status' },
];

const MY_LIBRARY_ITEMS: HeaderLink[] = [
  { label: '나의 현황', href: '/my' },
  { label: '나의 서재', href: '/logs' },
  { label: '계정 설정', href: '/my/settings' },
];

/** 현재 주소의 경로로 활성 메뉴를 정합니다. */
function isActiveNavItem(href: string, pathname: string) {
  // 하위 경로(예: 공지 상세 /notices/3)에서도 상위 메뉴를 활성화합니다.
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isMyLibraryPath(pathname: string) {
  return pathname === '/my' || pathname.startsWith('/logs');
}

function isMyLibraryItemActive(href: string, pathname: string) {
  if (href === '/logs') {
    return pathname.startsWith('/logs');
  }

  return pathname === href;
}

function EventNavigation() {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const { pathname } = useLocation();
  const active = EVENT_ITEMS.some((item) => isActiveNavItem(item.href, pathname));

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div
      ref={container}
      className="header-event-menu"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setOpen(true);
      }}
      onPointerLeave={() => {
        if (!container.current?.contains(document.activeElement)) setOpen(false);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="nav-dropdown-trigger header-event-menu__trigger"
        aria-expanded={open}
        aria-controls={panelId}
        aria-current={active ? 'page' : undefined}
        onClick={(event) => {
          // 마우스는 hover 직후에도 열린 상태를 유지하고, 키보드는 열기·닫기를 전환합니다.
          const keyboard = event.detail === 0;
          setOpen((current) => (keyboard ? !current : true));
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          setOpen(true);
          const last = event.key === 'ArrowUp';
          requestAnimationFrame(() => {
            const links = panel.current?.querySelectorAll('a');
            links?.[last ? links.length - 1 : 0]?.focus();
          });
        }}
      >
        행사안내
        <svg
          className="header-event-menu__chevron"
          data-open={open}
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden="true"
        >
          <path
            d="m2.5 4.5 3.5 3 3.5-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div
        ref={panel}
        id={panelId}
        className="nav-dropdown-menu header-event-menu__panel"
        data-open={open}
        aria-hidden={!open}
        inert={!open}
      >
        {EVENT_ITEMS.map((item) => (
          <Link
            key={item.href}
            to={item.href}
            aria-current={isActiveNavItem(item.href, pathname) ? 'page' : undefined}
            onClick={() => setOpen(false)}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

function Header() {
  // 모바일 메뉴는 연 시점의 주소(location.key)에 묶어, 페이지를 이동하면 별도 처리 없이 닫힙니다.
  const [mobileMenuKey, setMobileMenuKey] = useState<string | null>(null);
  const [isMyLibraryDropdownHidden, setIsMyLibraryDropdownHidden] = useState(false);
  const location = useLocation();
  const isMobileMenuOpen = mobileMenuKey === location.key;
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const { user, isAuthenticated, isInitializing, logout } = useAuth();
  const hasAuthSession = isAuthenticated || isInitializing;
  const hasAdminRole = isAdminRole(user?.role);

  const isMyLibraryActive = isMyLibraryPath(location.pathname);

  const closeMobileMenu = () => {
    setMobileMenuKey(null);
  };

  // 열린 모바일 메뉴는 ESC 또는 헤더 바깥(본문 가림막 포함)을 누르면 닫습니다.
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const outside = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setMobileMenuKey(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMobileMenuKey(null);
      menuButtonRef.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [isMobileMenuOpen]);

  const hideMyLibraryDropdown = () => {
    setIsMyLibraryDropdownHidden(true);
  };

  const handleLogout = () => {
    logout();
    closeMobileMenu();
    navigate('/');
  };

  return (
    <>
      <a className="skip-link" href="#main">
        본문 바로가기
      </a>

      <div className="topbar" role="region" aria-label="도서관 바로가기">
        <div className="wrap topbar-inner">
          <div className="topbar-title">
            Hankuk University of Foreign Studies · Global Campus Library
          </div>

          <nav className="topbar-links" aria-label="상단 유틸리티">
            {TOPBAR_LINKS.map((link) =>
              link.external ? (
                <a key={link.label} href={link.href} {...getExternalLinkAttrs(link)}>
                  {link.label}
                </a>
              ) : (
                <Link key={link.label} to={link.href}>
                  {link.label}
                </Link>
              ),
            )}
            {isAuthenticated && (
              <a className="topbar-switch-account" href="/login" target="_blank" rel="noopener">
                다른 계정으로 로그인
              </a>
            )}
          </nav>
        </div>
      </div>

      <header ref={headerRef} className="site-header">
        <div className="wrap header-main">
          <Link
            className="brand"
            to="/"
            aria-label="한국외국어대학교 글로벌캠퍼스 도서관 독서마라톤 홈"
          >
            <img src="/hufs_global_library_logo.png" alt="한국외국어대학교 글로벌캠퍼스 도서관" />
          </Link>

          <nav className="global-nav" aria-label="주메뉴">
            <EventNavigation key={location.key} />
            {NAV_ITEMS.map((item) => {
              const isActive = isActiveNavItem(item.href, location.pathname);

              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={isActive ? 'is-active' : undefined}
                >
                  {item.label}
                </Link>
              );
            })}

            {hasAdminRole ? (
              <Link to="/admin" className="nav-login-link">
                관리자
              </Link>
            ) : (
              <div
                className={['nav-dropdown', isMyLibraryDropdownHidden ? 'is-hidden' : '']
                  .filter(Boolean)
                  .join(' ')}
                onMouseLeave={() => setIsMyLibraryDropdownHidden(false)}
              >
                <Link
                  to="/my"
                  className="nav-dropdown-trigger"
                  aria-haspopup="true"
                  aria-current={isMyLibraryActive ? 'page' : undefined}
                  onClick={hideMyLibraryDropdown}
                >
                  나의 기록
                </Link>
                <div className="nav-dropdown-menu" aria-label="나의 기록">
                  {MY_LIBRARY_ITEMS.map((item) => {
                    const isActive = isMyLibraryItemActive(item.href, location.pathname);

                    return (
                      <Link
                        key={item.href}
                        to={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={hideMyLibraryDropdown}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {hasAuthSession ? (
              <button
                type="button"
                className="nav-auth-button nav-login-link nav-session-link"
                onClick={handleLogout}
              >
                로그아웃
              </button>
            ) : (
              <Link
                to="/login"
                aria-current={location.pathname === '/login' ? 'page' : undefined}
                className={[
                  location.pathname === '/login' ? 'is-active' : '',
                  'nav-login-link',
                  'nav-session-link',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                로그인
              </Link>
            )}
          </nav>

          <button
            ref={menuButtonRef}
            className="mobile-menu-button"
            type="button"
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobilePanel"
            aria-label={isMobileMenuOpen ? '모바일 메뉴 닫기' : '모바일 메뉴 열기'}
            onClick={() => setMobileMenuKey(isMobileMenuOpen ? null : location.key)}
          >
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
              <path className="mobile-menu-icon-line mobile-menu-icon-line--top" d="M3 6h16" />
              <path className="mobile-menu-icon-line mobile-menu-icon-line--middle" d="M3 11h16" />
              <path className="mobile-menu-icon-line mobile-menu-icon-line--bottom" d="M3 16h16" />
            </svg>
          </button>
        </div>

        <nav
          className={`mobile-panel${isMobileMenuOpen ? ' is-open' : ''}`}
          id="mobilePanel"
          aria-label="모바일 주메뉴"
          aria-hidden={!isMobileMenuOpen}
          inert={!isMobileMenuOpen}
        >
          <div className="wrap mobile-panel-inner">
            <div className="mobile-nav-group" role="group" aria-labelledby="mobileEventGroup">
              <span className="mobile-nav-group-title" id="mobileEventGroup">
                행사안내
              </span>
              {EVENT_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  to={item.href}
                  onClick={closeMobileMenu}
                  aria-current={isActiveNavItem(item.href, location.pathname) ? 'page' : undefined}
                  className="mobile-nav-sublink"
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <div className="mobile-nav-primary">
              {NAV_ITEMS.map((item) => {
                const isActive = isActiveNavItem(item.href, location.pathname);

                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={closeMobileMenu}
                    aria-current={isActive ? 'page' : undefined}
                    className={`mobile-nav-link${isActive ? ' is-active' : ''}`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>

            {hasAdminRole ? (
              <div className="mobile-nav-primary">
                <Link to="/admin" onClick={closeMobileMenu} className="mobile-nav-link">
                  관리자 대시보드
                </Link>
              </div>
            ) : (
              <div className="mobile-nav-group" role="group" aria-labelledby="mobileLibraryGroup">
                <span
                  className={`mobile-nav-group-title${isMyLibraryActive ? ' is-active' : ''}`}
                  id="mobileLibraryGroup"
                >
                  나의 기록
                </span>
                {MY_LIBRARY_ITEMS.map((item) => {
                  const isActive = isMyLibraryItemActive(item.href, location.pathname);

                  return (
                    <Link
                      key={item.href}
                      to={item.href}
                      onClick={closeMobileMenu}
                      aria-current={isActive ? 'page' : undefined}
                      className="mobile-nav-sublink"
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            )}

            <div className="mobile-nav-account">
              {hasAuthSession ? (
                <button type="button" className="mobile-auth-button" onClick={handleLogout}>
                  로그아웃
                </button>
              ) : (
                <Link
                  to="/login"
                  onClick={closeMobileMenu}
                  aria-current={location.pathname === '/login' ? 'page' : undefined}
                  className="mobile-session-link"
                >
                  로그인
                </Link>
              )}
              {isAuthenticated && (
                <a
                  className="mobile-switch-account"
                  href="/login"
                  target="_blank"
                  rel="noopener"
                  onClick={closeMobileMenu}
                >
                  다른 계정으로 로그인
                </a>
              )}
            </div>
          </div>
        </nav>
      </header>

      <div
        className={`mobile-menu-scrim${isMobileMenuOpen ? ' is-open' : ''}`}
        aria-hidden="true"
      />
    </>
  );
}

export default Header;
