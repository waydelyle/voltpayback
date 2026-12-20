"use client";

import type { AnchorHTMLAttributes, MouseEvent } from "react";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  /** `id` of the on-page section to scroll to. */
  targetId: string;
};

/**
 * In-page jump link. It is a plain `#id` anchor without JavaScript. With JavaScript it scrolls
 * and moves focus itself, leaving the URL untouched: the calculators re-read the URL on history
 * and fragment changes, and a jump must never reset inputs someone has already typed.
 */
export function JumpLink({ targetId, onClick, children, ...rest }: Props) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = document.getElementById(targetId);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  }

  return (
    <a href={`#${targetId}`} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
