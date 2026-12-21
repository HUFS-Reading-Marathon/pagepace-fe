import { useState } from 'react';
import { getApiErrorMessage } from '../../../api/apiClient';
import NoticeMailPreviewDialog, { type NoticeMailPreview } from './NoticeMailPreviewDialog';

type Props = {
  /** 지금 입력한 내용으로 메일을 그려 옵니다. 아무것도 저장하거나 보내지 않습니다. */
  load: () => Promise<NoticeMailPreview | null | undefined>;
  disabled?: boolean;
  label?: string;
  className?: string;
};

/** 메일을 보내는 곳마다 붙이는 '메일 미리보기' 버튼. 누르면 참가자가 받을 모양 그대로 보여 줍니다. */
export default function NoticeMailPreviewButton({
  load,
  disabled,
  label = '메일 미리보기',
  className = 'admin-button',
}: Props) {
  const [state, setState] = useState<{ preview: NoticeMailPreview | null; error: string } | null>(
    null,
  );
  const open = () => {
    setState({ preview: null, error: '' });
    load()
      .then((preview) =>
        setState(
          preview
            ? { preview, error: '' }
            : { preview: null, error: '미리보기를 불러오지 못했습니다.' },
        ),
      )
      .catch((failure: unknown) =>
        setState({
          preview: null,
          error: getApiErrorMessage(failure, '미리보기를 불러오지 못했습니다.'),
        }),
      );
  };
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={open}>
        {label}
      </button>
      {state && (
        <NoticeMailPreviewDialog
          preview={state.preview}
          error={state.error}
          onClose={() => setState(null)}
        />
      )}
    </>
  );
}
