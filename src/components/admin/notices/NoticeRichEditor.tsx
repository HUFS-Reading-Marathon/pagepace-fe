import { useRef, useState, type ReactNode } from 'react';
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  useEditorState,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import type { Mark } from '@tiptap/pm/model';
import { Placeholder } from '@tiptap/extensions';
import type { NoticeColor } from '../../../api/noticeApi';
import {
  createNoticeExtensions,
  parseStoredNotice,
  serializeStoredNotice,
} from '../../notices/noticeMarkdown';
import {
  getNoticeImageKeys,
  getSafeNoticeHref,
  NOTICE_TEXT_SIZES,
  NOTICE_TEXT_COLORS,
} from '../../../utils/noticeContent';
import NoticeInlineImage from '../../notices/NoticeInlineImage';
import { NOTICE_IMAGE_ACCEPT } from '../../../utils/noticeAttachments';
import '../../notices/notice-body.css';

export type NoticeEditorChange = { content: string; isEmpty: boolean };

function toChange(editor: Editor): NoticeEditorChange {
  const doc = editor.getJSON();
  const blocks = [...(doc.content ?? [])];

  // 편집기가 목록·인용문 뒤에 자동으로 두는 빈 줄 등, 본문 끝의 빈 문단은 저장하지 않습니다.
  while (blocks.length > 1 && blocks.at(-1)?.type === 'paragraph' && !blocks.at(-1)?.content) {
    blocks.pop();
  }

  const content = serializeStoredNotice({ ...doc, content: blocks });
  return {
    content,
    isEmpty: !editor.getText().trim() && getNoticeImageKeys(content).size === 0,
  };
}

/** 'lib.hufs.ac.kr'처럼 프로토콜 없이 입력한 주소는 https로 봅니다. */
function normalizeLinkInput(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

const COLOR_LABELS = { red: '빨강', black: '검정', blue: '파랑' } as const;

function selectedTextStyles(editor: Editor) {
  const { doc, selection, storedMarks } = editor.state;
  const colors = new Set<string>();
  const sizes = new Set<string>();
  const readMarks = (marks: readonly Mark[]) => {
    colors.add(String(marks.find((mark) => mark.type.name === 'noticeColor')?.attrs.color ?? ''));
    sizes.add(String(marks.find((mark) => mark.type.name === 'noticeSize')?.attrs.size ?? ''));
  };

  if (selection.empty) {
    readMarks(storedMarks ?? selection.$from.marks());
  } else {
    doc.nodesBetween(selection.from, selection.to, (node) => {
      if (node.isText) readMarks(node.marks);
    });
  }
  return {
    textColors: [...colors],
    textSize: sizes.size > 1 ? 'mixed' : ([...sizes][0] ?? ''),
  };
}

function NoticeImageView({ node }: NodeViewProps) {
  return (
    <NodeViewWrapper
      as="figure"
      className="notice-body__figure"
      contentEditable={false}
      data-drag-handle
    >
      <NoticeInlineImage inlineKey={node.attrs.inlineKey} alt={node.attrs.alt} />
    </NodeViewWrapper>
  );
}

const renderImageView = ReactNodeViewRenderer(NoticeImageView);

const ICON = { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': true } as const;
const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean | 'mixed';
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="notice-editor__tool"
      aria-label={label}
      title={label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      // 버튼을 눌러도 본문 선택 영역이 풀리지 않게 합니다.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/**
 * 공지 본문 편집기. 툴바나 Markdown 단축 입력(## , - , 1. , > , **굵게**, *기울임*)으로 서식을 넣고,
 * 글자 크기와 색은 선택한 글자에 적용하며, 미리보기·학생 화면과 같은 서식으로 저장합니다.
 */
export default function NoticeRichEditor({
  initialContent,
  color,
  hidden,
  onChange,
  onAddImages,
}: {
  initialContent: string;
  color: NoticeColor;
  hidden?: boolean;
  onChange: (change: NoticeEditorChange) => void;
  onAddImages: (files: File[]) => { inlineKey: string; alt: string }[];
}) {
  const imageInput = useRef<HTMLInputElement>(null);
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const [linkError, setLinkError] = useState('');
  const editor = useEditor({
    extensions: [
      ...createNoticeExtensions(renderImageView),
      Placeholder.configure({ placeholder: '공지 내용을 입력하세요.' }),
    ],
    content: parseStoredNotice(initialContent),
    editorProps: {
      attributes: {
        class: 'notice-editor__content',
        'aria-label': '공지 본문',
        'aria-multiline': 'true',
        role: 'textbox',
      },
    },
    onUpdate: ({ editor: current }) => onChange(toChange(current)),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      ...selectedTextStyles(current),
      paragraph: current.isActive('paragraph'),
      h2: current.isActive('heading', { level: 2 }),
      h3: current.isActive('heading', { level: 3 }),
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
      blockquote: current.isActive('blockquote'),
      link: current.isActive('link'),
      href: (current.getAttributes('link').href as string | undefined) ?? '',
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();

  function insertImages(files: File[], position?: number) {
    if (!files.length) return;
    const images = onAddImages(files);
    if (!images.length) return;
    const target = position ?? editor.state.selection;
    chain()
      .insertContentAt(
        target,
        images.map((attrs) => ({ type: 'noticeImage', attrs })),
      )
      .command(({ tr }) => {
        closeHistory(tr);
        const lastKey = images[images.length - 1].inlineKey;
        let after = -1;
        tr.doc.descendants((node, pos) => {
          if (node.type.name === 'noticeImage' && node.attrs.inlineKey === lastKey)
            after = pos + node.nodeSize;
        });
        if (after === -1) return false;
        // 사진 뒤에 이어 쓸 문단이 없으면 같은 실행 취소 단위로 만듭니다.
        if (!tr.doc.resolve(after).nodeAfter?.isTextblock)
          tr.insert(after, editor.schema.nodes.paragraph.create());
        tr.setSelection(TextSelection.create(tr.doc, after + 1));
        return true;
      })
      .scrollIntoView()
      .run();
    editor.view.dispatch(closeHistory(editor.state.tr));
  }

  const openLinkForm = () => {
    setLinkError('');
    setLinkDraft(state.href || '');
  };

  // 공지 작성 화면 전체가 <form>이라, 링크 입력은 중첩 form 없이 Enter·버튼으로 적용합니다.
  const applyLink = () => {
    const raw = normalizeLinkInput(linkDraft ?? '');
    const href = getSafeNoticeHref(raw);

    if (!href) {
      setLinkError('http(s)·mailto·tel 주소나 /로 시작하는 사이트 안 경로만 연결할 수 있습니다.');
      return;
    }

    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain()
        .insertContent({ type: 'text', text: raw, marks: [{ type: 'link', attrs: { href } }] })
        .run();
    } else {
      chain().extendMarkRange('link').setLink({ href }).run();
    }
    setLinkDraft(null);
  };

  const removeLink = () => {
    chain().extendMarkRange('link').unsetLink().run();
    setLinkDraft(null);
  };

  return (
    <div className="notice-editor" hidden={hidden}>
      <div className="notice-editor__toolbar" role="toolbar" aria-label="본문 서식">
        <ToolButton
          label="일반 본문"
          active={state.paragraph && !state.bulletList && !state.orderedList && !state.blockquote}
          onClick={() => chain().setParagraph().run()}
        >
          <svg {...ICON}>
            <path {...STROKE} d="M3 4h10M3 8h10M3 12h6" />
          </svg>
        </ToolButton>
        <ToolButton
          label="제목 2"
          active={state.h2}
          onClick={() => chain().toggleHeading({ level: 2 }).run()}
        >
          <span className="notice-editor__tool-text">H2</span>
        </ToolButton>
        <ToolButton
          label="제목 3"
          active={state.h3}
          onClick={() => chain().toggleHeading({ level: 3 }).run()}
        >
          <span className="notice-editor__tool-text">H3</span>
        </ToolButton>
        <span className="notice-editor__divider" aria-hidden="true" />
        <label className="notice-editor__size">
          <span>글자 크기</span>
          <select
            aria-label="글자 크기"
            value={state.textSize}
            onChange={(event) => {
              const size = Number(event.target.value);
              if (size) chain().setMark('noticeSize', { size }).run();
              else chain().unsetMark('noticeSize').run();
            }}
          >
            {state.textSize === 'mixed' && (
              <option value="mixed" disabled>
                혼합
              </option>
            )}
            <option value="">기본</option>
            {NOTICE_TEXT_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}pt
              </option>
            ))}
          </select>
        </label>
        <div className="notice-editor__palette" role="group" aria-label="글자색">
          {NOTICE_TEXT_COLORS.map((value) => (
            <ToolButton
              key={value}
              label={`글자색 ${COLOR_LABELS[value]}`}
              active={
                state.textColors.includes(value)
                  ? state.textColors.length === 1
                    ? true
                    : 'mixed'
                  : false
              }
              onClick={() => chain().setMark('noticeColor', { color: value }).run()}
            >
              <span aria-hidden="true" className="notice-editor__swatch" data-swatch={value} />
            </ToolButton>
          ))}
          <ToolButton label="기본 글자색" onClick={() => chain().unsetMark('noticeColor').run()}>
            <span className="notice-editor__default-color">기본색</span>
          </ToolButton>
        </div>
        <span className="notice-editor__divider" aria-hidden="true" />
        <ToolButton label="굵게" active={state.bold} onClick={() => chain().toggleBold().run()}>
          <svg {...ICON}>
            <path
              {...STROKE}
              strokeWidth={1.9}
              d="M5 3h4a2.5 2.5 0 0 1 0 5H5zM5 8h4.6a2.5 2.5 0 0 1 0 5H5z"
            />
          </svg>
        </ToolButton>
        <ToolButton
          label="기울임"
          active={state.italic}
          onClick={() => chain().toggleItalic().run()}
        >
          <svg {...ICON}>
            <path {...STROKE} d="M10 3H6.5M9.5 13H6M9 3 7 13" />
          </svg>
        </ToolButton>
        <button
          type="button"
          className="notice-editor__tool notice-editor__insert-image"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => imageInput.current?.click()}
          title="커서 위치에 사진 삽입"
          aria-label="본문에 사진 삽입"
        >
          <svg {...ICON}>
            <rect {...STROKE} x="2" y="2" width="12" height="12" rx="2" />
            <path {...STROKE} d="m3 12 3.5-4 2.5 2 2-2.5 2.5 3" />
            <circle cx="10.4" cy="5.3" r="1" fill="currentColor" />
          </svg>
          사진 삽입
        </button>
        <input
          hidden
          type="file"
          ref={imageInput}
          accept={NOTICE_IMAGE_ACCEPT}
          multiple
          aria-label="본문 사진 선택"
          onChange={(event) => {
            insertImages(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
        <ToolButton label="링크" active={state.link} onClick={openLinkForm}>
          <svg {...ICON}>
            <path
              {...STROKE}
              d="M6.5 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-.8.8M9.5 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l.8-.8"
            />
          </svg>
        </ToolButton>
        <span className="notice-editor__divider" aria-hidden="true" />
        <ToolButton
          label="글머리 기호 목록"
          active={state.bulletList}
          onClick={() => chain().toggleBulletList().run()}
        >
          <svg {...ICON}>
            <path {...STROKE} d="M6.5 4H13M6.5 8H13M6.5 12H13" />
            <circle cx="3.2" cy="4" r="1" fill="currentColor" />
            <circle cx="3.2" cy="8" r="1" fill="currentColor" />
            <circle cx="3.2" cy="12" r="1" fill="currentColor" />
          </svg>
        </ToolButton>
        <ToolButton
          label="번호 목록"
          active={state.orderedList}
          onClick={() => chain().toggleOrderedList().run()}
        >
          <svg {...ICON}>
            <path
              {...STROKE}
              d="M7 4h6M7 8h6M7 12h6M2.5 3l1-.5V6M2.3 9.2a1 1 0 0 1 1.8.5c0 .8-1.8 1.6-1.8 2.3h2"
            />
          </svg>
        </ToolButton>
        <ToolButton
          label="인용문"
          active={state.blockquote}
          onClick={() => chain().toggleBlockquote().run()}
        >
          <svg {...ICON}>
            <path {...STROKE} d="M3 3v10M6.5 5H13M6.5 8H13M6.5 11H11" />
          </svg>
        </ToolButton>
        <span className="notice-editor__divider" aria-hidden="true" />
        <ToolButton
          label="실행 취소"
          disabled={!state.canUndo}
          onClick={() => chain().undo().run()}
        >
          <svg {...ICON}>
            <path {...STROKE} d="M5.5 4 2.5 7l3 3M2.5 7H10a3.5 3.5 0 0 1 0 7H8" />
          </svg>
        </ToolButton>
        <ToolButton
          label="다시 실행"
          disabled={!state.canRedo}
          onClick={() => chain().redo().run()}
        >
          <svg {...ICON}>
            <path {...STROKE} d="m10.5 4 3 3-3 3M13.5 7H6a3.5 3.5 0 0 0 0 7h2" />
          </svg>
        </ToolButton>
      </div>

      {linkDraft !== null && (
        <div className="notice-editor__link" role="group" aria-label="링크 주소 입력">
          <input
            type="text"
            inputMode="url"
            aria-label="링크 주소"
            placeholder="https://lib.hufs.ac.kr/…"
            value={linkDraft}
            autoFocus
            onChange={(event) => {
              setLinkDraft(event.target.value);
              setLinkError('');
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyLink();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setLinkDraft(null);
                editor.commands.focus();
              }
            }}
          />
          <button type="button" className="admin-button" onClick={applyLink}>
            적용
          </button>
          {state.link && (
            <button type="button" className="admin-button" onClick={removeLink}>
              링크 해제
            </button>
          )}
          <button type="button" className="admin-button" onClick={() => setLinkDraft(null)}>
            취소
          </button>
          {linkError && (
            <p className="notice-editor__link-error" role="alert">
              {linkError}
            </p>
          )}
        </div>
      )}

      <div
        className="notice-editor__surface notice-body notice-body--rich"
        data-color={color}
        onDragOverCapture={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDropCapture={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.stopPropagation();
          const target = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
          insertImages(Array.from(event.dataTransfer.files), target?.pos);
        }}
        onPasteCapture={(event) => {
          const files = Array.from(event.clipboardData.files);
          if (!files.length) return;
          event.preventDefault();
          event.stopPropagation();
          insertImages(files);
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
