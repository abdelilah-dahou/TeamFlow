"use client";

import * as React from "react";
import { useRef } from "react";
import { useDialog } from "./use-dialog";

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  /** What screen readers call the panel. */
  label: string;
  children: React.ReactNode;
}

/** A panel over the right side of the page, for a record next to its list. On a phone it is the whole screen. */
export function Drawer({ isOpen, onClose, label, children }: DrawerProps) {
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, isOpen, onClose);
  if (!isOpen) return null;
  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex animate-fade justify-end bg-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="flex h-dvh w-full animate-panel flex-col overflow-hidden border-line bg-surface text-ink shadow-modal focus:outline-none sm:max-w-2xl sm:border-l"
      >
        {children}
      </div>
    </div>
  );
}
