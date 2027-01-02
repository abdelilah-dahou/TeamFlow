"use client";

import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** The dialogs that are open now, the newest last. Only that one answers the keyboard. */
const open: symbol[] = [];

function keepTabInside(event: KeyboardEvent, box: HTMLElement) {
  const stops = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.offsetParent !== null);
  if (!stops.length) return event.preventDefault();
  const [first, last] = [stops[0], stops[stops.length - 1]];
  const at = document.activeElement;
  if (event.shiftKey ? at === first || at === box : at === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (!box.contains(at)) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * What every dialog, sheet and side panel does: the keyboard stays inside, Escape closes it, the page
 * behind it does not scroll, and afterwards the focus is back where it was. The box needs tabIndex={-1}.
 */
export function useDialog(box: RefObject<HTMLElement | null>, isOpen: boolean, onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const me = Symbol("dialog");
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    open.push(me);
    document.body.style.overflow = "hidden";
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (open[open.length - 1] !== me || !box.current) return;
      if (event.key === "Escape") close.current();
      if (event.key === "Tab") keepTabInside(event, box.current);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      open.splice(open.indexOf(me), 1);
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, [isOpen, box]);
}
