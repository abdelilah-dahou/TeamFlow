"use client";

import * as React from "react";
import { useId, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button";
import { useDialog } from "./use-dialog";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl";
}

const MAX_WIDTHS = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  xl: "sm:max-w-xl",
  "2xl": "sm:max-w-2xl",
  "3xl": "sm:max-w-3xl",
  "4xl": "sm:max-w-4xl",
};

/** A dialog in the middle of a computer's screen, and a sheet from below on a phone, near the thumb. */
export function Modal({ isOpen, onClose, title, description, children, className, maxWidth = "lg" }: ModalProps) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useDialog(box, isOpen, onClose);
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade items-end justify-center bg-overlay sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={title ? `${id}-title` : undefined}
        aria-describedby={description ? `${id}-text` : undefined}
        className={cn(
          "relative flex max-h-[92dvh] w-full animate-rise flex-col rounded-t-modal border border-line bg-surface-overlay text-ink shadow-modal focus:outline-none sm:rounded-modal",
          MAX_WIDTHS[maxWidth],
          className
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-4 pt-5 sm:px-6">
          <div className="min-w-0 pt-1">
            {title && (
              <h2 id={`${id}-title`} className="text-lg font-bold text-ink">
                {title}
              </h2>
            )}
            {description && (
              <p id={`${id}-text`} className="mt-1 text-xs text-ink-muted">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className={buttonVariants({ variant: "ghost", size: "icon", className: "-mr-2 text-ink-muted" })}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
          {children}
        </div>
      </div>
    </div>
  );
}

/** The buttons that end a dialog: the main one last, and under each other on a narrow phone. */
export function ModalActions({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col-reverse gap-2 pt-5 min-[420px]:flex-row min-[420px]:justify-end", className)}
      {...props}
    />
  );
}
