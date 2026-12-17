"use client";

import { forwardRef, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Input, type InputProps } from "./input";

export interface ComboboxOption {
  id: string;
  label: string;
  /** A second, quieter line, e.g. the town of an address. */
  detail?: string;
}

export interface ComboboxProps extends InputProps {
  /** Suggestions for what is typed. The list shows while the field has focus and there are some. */
  options: ComboboxOption[];
  onOptionSelect: (option: ComboboxOption) => void;
  /** Names the list for screen readers, e.g. "Suggested places". */
  listLabel: string;
  /** Announced when the suggestions change, e.g. (n) => `${n} suggestions`. */
  countLabel: (count: number) => string;
  /** Shown under the options (e.g. "Powered by Google"). */
  footer?: ReactNode;
}

/**
 * A text box with suggestions (ARIA combobox): typing stays free, the list only helps. Arrow keys move
 * through the suggestions, Enter picks one, Escape closes the list. Works with React Hook Form's
 * `register` like a plain Input.
 */
export const Combobox = forwardRef<HTMLInputElement, ComboboxProps>(function Combobox(
  { options, onOptionSelect, listLabel, countLabel, footer, onKeyDown, onFocus, onBlur, onChange, className, ...props },
  ref,
) {
  const listId = useId();
  const [focused, setFocused] = useState(false);
  // Closed with Escape or by picking; typing opens it again.
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(-1);
  const [previousOptions, setPreviousOptions] = useState(options);
  if (options !== previousOptions) {
    setPreviousOptions(options);
    setActive(-1);
  }

  const open = focused && !dismissed && options.length > 0;
  const optionId = (index: number) => `${listId}-${index}`;

  function pick(option: ComboboxOption) {
    setDismissed(true);
    setActive(-1);
    onOptionSelect(option);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented || options.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setDismissed(false);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => (open ? (current + step + options.length) % options.length : step === 1 ? 0 : options.length - 1));
    } else if (event.key === "Enter" && open && active >= 0) {
      event.preventDefault();
      pick(options[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setDismissed(true);
    }
  }

  return (
    <div className={cn("relative", className)}>
      <Input
        ref={ref}
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          setDismissed(false);
          onChange?.(event);
        }}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          setActive(-1);
          onBlur?.(event);
        }}
        {...props}
      />
      <div
        data-surface="card"
        hidden={!open}
        className="absolute inset-x-0 top-full z-(--z-overlay) mt-1 overflow-hidden rounded-md border border-border-strong bg-card text-foreground shadow-md"
      >
        <ul id={listId} role="listbox" aria-label={listLabel} className="flex flex-col p-1">
          {options.map((option, index) => (
            <li
              key={option.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === active}
              // Keeps the focus in the text box, so the click picks instead of closing the list.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(option)}
              className={cn(
                "flex min-h-control-sm cursor-pointer flex-col justify-center rounded-md px-3 py-1.5",
                index === active && "bg-surface-muted",
              )}
            >
              <span className="text-sm font-medium">{option.label}</span>
              {option.detail && <span className="text-xs text-muted">{option.detail}</span>}
            </li>
          ))}
        </ul>
        {footer && <div className="border-t border-border px-3 py-1.5 text-xs text-muted">{footer}</div>}
      </div>
      <span role="status" className="sr-only">
        {open ? countLabel(options.length) : ""}
      </span>
    </div>
  );
});
