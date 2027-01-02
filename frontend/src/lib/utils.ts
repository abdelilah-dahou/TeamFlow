import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Teaches twMerge the chart's own size, radius and shadow names (globals.css). */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["caption"],
      radius: ["control", "card", "modal"],
      shadow: ["float", "modal", "red"],
    },
  },
});

/**
 * Utility for combining Tailwind CSS class names with clsx and twMerge.
 * Handles conditional classes, arrays, and resolves conflicting Tailwind utilities.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Turns an API value such as `rolled_back` into a label: "Rolled back". */
export function valueLabel(value: string): string {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// A throwaway line for a test of the pipelines.
