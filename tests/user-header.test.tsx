import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import Footer from '../src/components/layout/Footer';
import Header from '../src/components/layout/Header';

vi.mock('../src/auth', () => ({
  useAuth: () => ({ user: null, isAuthenticated: false, isInitializing: false, logout: vi.fn() }),
  isAdminRole: () => false,
}));

const render = (path: string, element: React.ReactElement = <Header />) =>
  renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>);
const mainNav = (html: string) => html.match(/<nav class="global-nav"[^>]*>([\s\S]*?)<\/nav>/)![1];

const linksOf = (html: string) =>
  [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(
    (match) => `${match[2]} ${match[1]}`,
  );

it('주메뉴는 행사안내 드롭다운 다음에 공지사항·문의·대회 현황 순서로 독립 페이지로 이동한다', () => {
  const nav = mainNav(render('/'));
  const eventMenu = nav.match(
    /^<div class="header-event-menu">(<button[^>]*>)행사안내<svg[\s\S]*?<\/button>(<div[^>]*>[\s\S]*?<\/div>)<\/div>/,
  )!;
  expect(eventMenu).not.toBeNull();
  expect(eventMenu[1]).toContain('aria-expanded="false"');
  expect(eventMenu[2]).toContain('class="nav-dropdown-menu header-event-menu__panel"');
  expect(eventMenu[2]).toContain('aria-hidden="true"');
  expect(linksOf(eventMenu[2])).toEqual([
    '행사 소개 /about',
    '코스 및 혜택 /courses',
    '참여방법 /guide',
  ]);
  expect(linksOf(nav.slice(eventMenu[0].length)).slice(0, 3)).toEqual([
    '공지사항 /notices',
    '문의 /inquiries',
    '대회 현황 /status',
  ]);
});

it('현재 경로로 활성 메뉴를 정하고, 행사안내 하위 경로와 공지 상세에서도 상위 메뉴를 활성화한다', () => {
  const active = (path: string) =>
    [...mainNav(render(path)).matchAll(/aria-current="page"[^>]*>([^<]+)</g)].map(
      (match) => match[1],
    );
  expect(active('/')).toEqual([]);
  expect(active('/about')).toEqual(['행사안내', '행사 소개']);
  expect(active('/courses')).toEqual(['행사안내', '코스 및 혜택']);
  expect(active('/guide')).toEqual(['행사안내', '참여방법']);
  expect(active('/notices')).toEqual(['공지사항']);
  expect(active('/notices/3')).toEqual(['공지사항']);
  expect(active('/inquiries')).toEqual(['문의']);
  expect(active('/status')).toEqual(['대회 현황']);
});

it('주메뉴 문의와 푸터 문의는 문의 게시판으로, 푸터 안내 링크는 독립 페이지로 간다', () => {
  const header = render('/');
  expect(mainNav(header)).toContain('href="/inquiries"');
  const topbar = header.match(/<nav class="topbar-links"[^>]*>([\s\S]*?)<\/nav>/)![1];
  expect(topbar).not.toContain('href="/inquiries"');
  expect(header).toContain('href="/inquiries"');
  expect(header).not.toContain('href="/#contact"');
  const footer = render('/', <Footer />);
  for (const href of ['/about', '/courses', '/guide', '/status', '/inquiries'])
    expect(footer).toContain(`href="${href}"`);
  expect(footer).not.toContain('href="/#contact"');
});
