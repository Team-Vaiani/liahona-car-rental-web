import { cn } from "@/lib/cn";
import { TAG_COLOR_CLASS } from "@/lib/vehicle-tags";
import type { VehicleTag } from "@/types";

/** One tag as the website shows it: its symbol (if any), then its words, in its colour. */
export function VehicleTagChip({ tag, size = "sm", className }: { tag: Pick<VehicleTag, "label" | "symbol" | "color">; size?: "xs" | "sm"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap",
        size === "xs" ? "px-2 py-px text-xs" : "px-2.5 py-0.5 text-xs md:text-sm",
        TAG_COLOR_CLASS[tag.color],
        className,
      )}
    >
      {tag.symbol && <span aria-hidden="true">{tag.symbol}</span>}
      {tag.label}
    </span>
  );
}

/** A car's tags in a wrapping row; nothing when it has none. */
export function VehicleTagList({ tags, label, size, className }: { tags: VehicleTag[]; label: string; size?: "xs" | "sm"; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <ul aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((tag) => (
        <li key={tag.id} className="flex">
          <VehicleTagChip tag={tag} size={size} />
        </li>
      ))}
    </ul>
  );
}
