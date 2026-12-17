import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The project's own shadow names (src/styles/tokens.css), so a `shadow-float` passed in replaces a
// component's default `shadow-sm` instead of both being kept.
const twMerge = extendTailwindMerge({
  extend: { theme: { shadow: ["button", "float", "showcase", "showcase-lead", "showcase-lift"] } },
});

/** Joins class names and resolves Tailwind conflicts (last one wins). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
