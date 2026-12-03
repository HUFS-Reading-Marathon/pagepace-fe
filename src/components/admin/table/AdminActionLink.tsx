import type { AnchorHTMLAttributes } from 'react';

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  disabled?: boolean;
  onActivate: () => void;
};

/** Ordinary clicks preserve the current list state; modified clicks open the link normally. */
export default function AdminActionLink({ href, disabled, onActivate, children, ...attrs }: Props) {
  return (
    <a
      {...attrs}
      href={disabled ? undefined : href}
      aria-disabled={disabled || undefined}
      onClick={(event) => {
        if (
          disabled ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onActivate();
      }}
    >
      {children}
    </a>
  );
}
