import { useState, type InputHTMLAttributes, type Ref } from 'react';

type SearchInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange'
> & {
  ref?: Ref<HTMLInputElement>;
  value: string;
  onValueChange: (value: string) => void;
};

/**
 * 주소(검색 파라미터)에 담기는 검색어 입력.
 * 주소 변경은 전환(transition)으로 늦게 반영되어, value를 그대로 묶으면 입력할 때마다 이전 값으로 되돌아가
 * 한글 조합이 끊깁니다(ㅁㅏㄴㅕ…). 입력 중에는 화면의 글자를 이 컴포넌트가 들고, 바깥 값이 바뀌면
 * (초기화·뒤로 가기 등 입력란에 초점이 없을 때) 그 값을 따릅니다.
 */
function SearchInput({ value, onValueChange, onFocus, onBlur, ...rest }: SearchInputProps) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const [lastValue, setLastValue] = useState(value);

  if (value !== lastValue) {
    setLastValue(value);
    if (!focused) setDraft(value);
  }

  return (
    <input
      {...rest}
      type="search"
      value={draft}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        // 입력을 마치면 주소에 반영된 값(앞뒤 공백 정리 등)과 맞춥니다.
        setDraft(value);
        onBlur?.(event);
      }}
      onChange={(event) => {
        setDraft(event.target.value);
        onValueChange(event.target.value);
      }}
    />
  );
}

export default SearchInput;
