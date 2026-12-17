"use client";

import type { ComponentProps, ReactNode } from "react";
import { Accordion as AccordionPrimitive } from "radix-ui";
import { cn } from "@/lib/cn";
import { ChevronDownIcon } from "./icons";

/**
 * A list of sections that open and close one by one (several can be open at once). Each item is a
 * bordered card; its trigger is a heading button with a chevron. Keyboard: Tab between triggers,
 * Enter or Space opens and closes, arrow keys move between them.
 */
export function Accordion({ className, ...props }: Omit<AccordionPrimitive.AccordionMultipleProps, "type">) {
  return <AccordionPrimitive.Root type="multiple" className={cn("flex flex-col gap-3", className)} {...props} />;
}

export function AccordionItem({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      data-surface="card"
      className={cn("rounded-lg border border-border bg-card text-foreground shadow-sm", className)}
      {...props}
    />
  );
}

/** The always-visible row. `aside` sits next to the title (e.g. status badges); it is part of the button. */
export function AccordionTrigger({
  children,
  aside,
  headingLevel: Heading = "h2",
  className,
  ...props
}: ComponentProps<typeof AccordionPrimitive.Trigger> & { aside?: ReactNode; headingLevel?: "h2" | "h3" }) {
  return (
    <AccordionPrimitive.Header asChild>
      <Heading className="text-lg">
        <AccordionPrimitive.Trigger
          className={cn(
            "group flex min-h-control w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 rounded-lg p-4 text-left font-semibold md:px-6",
            "transition-colors hover:bg-surface-muted",
            className,
          )}
          {...props}
        >
          <span className="min-w-0 flex-1">{children}</span>
          {aside && <span className="flex flex-wrap items-center gap-2 text-base font-normal">{aside}</span>}
          <ChevronDownIcon
            aria-hidden="true"
            className="size-5 shrink-0 transition-transform duration-(--duration-base) ease-out-strong group-data-[state=open]:rotate-180"
          />
        </AccordionPrimitive.Trigger>
      </Heading>
    </AccordionPrimitive.Header>
  );
}

export function AccordionContent({ className, ...props }: ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <AccordionPrimitive.Content className={cn("border-t border-border p-4 md:p-6", className)} {...props} />
  );
}
