import type { JSONContent } from '@tiptap/core';

/**
 * 공지 본문 형식 판별.
 *
 * 공지 API의 content는 문자열 하나뿐이라, 새 편집기로 저장한 Markdown 본문은 첫 줄에 이 표식을 붙여
 * 기존 일반 텍스트 공지와 구분합니다. 표식이 없는 본문은 예전처럼 입력한 그대로(줄바꿈·공백 유지) 보여 주며,
 * '*', '#', '1.' 같은 글자가 뜻하지 않은 서식으로 바뀌지 않습니다.
 */
export const NOTICE_MARKDOWN_MARKER = '<!-- pagepace:markdown -->';

export const NOTICE_STYLED_MARKER = '<!-- pagepace:styled-v1 -->';
export const NOTICE_TEXT_COLORS = ['red', 'black', 'blue'] as const;
export const NOTICE_TEXT_SIZES = [10, 12, 14, 16, 18, 24, 32] as const;

export function isNoticeTextColor(value: unknown): value is (typeof NOTICE_TEXT_COLORS)[number] {
  return NOTICE_TEXT_COLORS.some((color) => color === value);
}

export function isNoticeTextSize(value: unknown): value is (typeof NOTICE_TEXT_SIZES)[number] {
  return NOTICE_TEXT_SIZES.some((size) => size === value);
}

export function isNoticeImageKey(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
  );
}

const BLOCKS = ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'noticeImage'];
const INLINE = ['text', 'hardBreak'];
const CHILD_TYPES: Record<string, readonly string[]> = {
  doc: BLOCKS,
  paragraph: INLINE,
  heading: INLINE,
  bulletList: ['listItem'],
  orderedList: ['listItem'],
  blockquote: BLOCKS,
  listItem: BLOCKS,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

type NoticeMark = NonNullable<JSONContent['marks']>[number];

function safeMark(value: unknown): NoticeMark | null {
  if (!isRecord(value)) return null;
  const attrs = isRecord(value.attrs) ? value.attrs : {};
  switch (value.type) {
    case 'bold':
    case 'italic':
      return { type: value.type };
    case 'link': {
      const href = getSafeNoticeHref(attrs.href);
      return href ? { type: 'link', attrs: { href } } : null;
    }
    case 'noticeSize':
      return isNoticeTextSize(attrs.size)
        ? { type: 'noticeSize', attrs: { size: attrs.size } }
        : null;
    case 'noticeColor':
      return isNoticeTextColor(attrs.color)
        ? { type: 'noticeColor', attrs: { color: attrs.color } }
        : null;
    default:
      return null;
  }
}

// 저장된 문서는 외부 입력으로 취급합니다. 지원하는 노드·속성만 새로 구성하며 HTML은 해석하지 않습니다.
function safeNode(value: unknown, allowed: readonly string[], depth = 0): JSONContent | null {
  if (
    depth > 60 ||
    !isRecord(value) ||
    typeof value.type !== 'string' ||
    !allowed.includes(value.type)
  )
    return null;
  const type = value.type;
  if (type === 'hardBreak') return { type };
  if (type === 'noticeImage') {
    const attrs = isRecord(value.attrs) ? value.attrs : {};
    return isNoticeImageKey(attrs.inlineKey)
      ? {
          type,
          attrs: {
            inlineKey: attrs.inlineKey,
            alt: typeof attrs.alt === 'string' ? attrs.alt.slice(0, 255) : '',
          },
        }
      : null;
  }
  if (type === 'text') {
    if (typeof value.text !== 'string' || !value.text) return null;
    const uniqueMarks = new Map<string, NoticeMark>();
    if (Array.isArray(value.marks)) {
      for (const candidate of value.marks) {
        const mark = safeMark(candidate);
        if (mark) uniqueMarks.set(mark.type, mark);
      }
    }
    const marks = [...uniqueMarks.values()];
    return marks.length ? { type, text: value.text, marks } : { type, text: value.text };
  }
  const node: JSONContent = { type };
  const attrs = isRecord(value.attrs) ? value.attrs : {};
  if (type === 'heading') node.attrs = { level: attrs.level === 3 ? 3 : 2 };
  if (
    type === 'orderedList' &&
    typeof attrs.start === 'number' &&
    Number.isSafeInteger(attrs.start) &&
    attrs.start > 1
  )
    node.attrs = { start: attrs.start };
  const children = Array.isArray(value.content)
    ? value.content
        .map((entry) => safeNode(entry, CHILD_TYPES[type], depth + 1))
        .filter((child) => child !== null)
    : [];
  if (type === 'listItem' && children[0]?.type !== 'paragraph')
    children.unshift({ type: 'paragraph' });
  if ((type === 'orderedList' || type === 'bulletList') && !children.length) return null;
  if ((type === 'doc' || type === 'blockquote') && !children.length)
    children.push({ type: 'paragraph' });
  if (children.length) node.content = children;
  return node;
}

export function readStyledNotice(content: string): JSONContent | null {
  if (!content.startsWith(NOTICE_STYLED_MARKER)) return null;
  try {
    return safeNode(JSON.parse(content.slice(NOTICE_STYLED_MARKER.length)), ['doc']);
  } catch {
    return null;
  }
}

export function storedStyledNotice(doc: JSONContent): string | null {
  function needsStyledFormat(node: JSONContent): boolean {
    return (
      node.type === 'noticeImage' ||
      !!node.marks?.some((mark) => mark.type === 'noticeSize' || mark.type === 'noticeColor') ||
      !!node.content?.some(needsStyledFormat)
    );
  }
  if (!needsStyledFormat(doc)) return null;
  const safe = safeNode(doc, ['doc']);
  return safe && needsStyledFormat(safe)
    ? `${NOTICE_STYLED_MARKER}\n${JSON.stringify(safe)}`
    : null;
}

export function getNoticeImageKeys(content: string): Set<string> {
  const keys = new Set<string>();
  const doc = readStyledNotice(content);
  function visit(node: JSONContent) {
    if (node.type === 'noticeImage') keys.add(node.attrs!.inlineKey);
    node.content?.forEach(visit);
  }
  if (doc) visit(doc);
  return keys;
}

function noticeDocText(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'noticeImage') return node.attrs?.alt ?? '';
  if (node.type === 'hardBreak') return '\n';
  const separator = node.type === 'paragraph' || node.type === 'heading' ? '' : '\n';
  return (node.content ?? []).map(noticeDocText).join(separator);
}

export type NoticeContentFormat = 'markdown' | 'plain' | 'styled';

export function getNoticeContentFormat(content: string): NoticeContentFormat {
  if (content.startsWith(NOTICE_STYLED_MARKER)) return 'styled';
  return content.startsWith(NOTICE_MARKDOWN_MARKER) ? 'markdown' : 'plain';
}

/** 본문 검색에는 서식 표식과 JSON 속성을 제외한 글자만 사용합니다. */
export function stripNoticeMarker(content: string) {
  if (content.startsWith(NOTICE_STYLED_MARKER)) {
    const doc = readStyledNotice(content);
    return doc ? noticeDocText(doc) : '';
  }
  return content.startsWith(NOTICE_MARKDOWN_MARKER)
    ? content.slice(NOTICE_MARKDOWN_MARKER.length).replace(/^\r?\n/, '')
    : content;
}

/** 편집기에서 만든 Markdown을 저장할 본문으로 */
export function toStoredNoticeContent(markdown: string) {
  return `${NOTICE_MARKDOWN_MARKER}\n${markdown}`;
}

type PlainParagraph = { type: 'paragraph'; content?: { type: 'text'; text: string }[] };

/**
 * 기존 일반 텍스트 공지를 편집기 문서로 바꿉니다. 한 줄은 한 문단, 빈 줄은 빈 문단이 되어
 * 예전 화면(pre-wrap)과 같은 줄 구성을 유지합니다. 줄 앞 공백은 Markdown에서 코드 블록으로
 * 해석되지 않도록 줄바꿈 없는 공백(U+00A0)으로 바꿔 들여쓰기 모양만 남깁니다.
 */
export function plainTextToNoticeDoc(text: string): { type: 'doc'; content: PlainParagraph[] } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  return {
    type: 'doc',
    content: lines.map((line) => {
      const value = line
        .replace(/\t/g, '    ')
        .replace(/^ +/, (spaces) => '\u00a0'.repeat(spaces.length));

      return value
        ? { type: 'paragraph', content: [{ type: 'text', text: value }] }
        : { type: 'paragraph' };
    }),
  };
}

const SAFE_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/**
 * 공지 링크로 허용할 주소만 돌려줍니다. http(s)·mailto·tel과 사이트 안 경로(/...)만 허용하고
 * javascript:, data: 같은 주소는 null을 돌려줘 링크로 만들지 않습니다.
 */
export function getSafeNoticeHref(href: unknown): string | null {
  if (typeof href !== 'string') return null;

  const value = href.trim();

  // 제어 문자(탭·줄바꿈 등)가 섞인 주소는 'java\tscript:'처럼 검사를 우회할 수 있어 거절합니다.
  const hasControlCharacter = [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
  if (!value || hasControlCharacter || value.includes('\\')) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;

  try {
    const url = new URL(value);
    return SAFE_LINK_PROTOCOLS.has(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** 공지 본문은 서식 표식을 포함해 MySQL TEXT의 UTF-8 바이트 범위에 저장됩니다. */
export function isNoticeBodyTooLong(content: string) {
  return new TextEncoder().encode(content).length > 65_535;
}
