import { Button } from "@/components/ui";
import { content } from "@/content";

const t = content.admin.bookings.detail;

/**
 * The common reasons as one-tap picks above a reason box. Picking one fills the box, where staff can still
 * change it, or they type their own from the start.
 */
export function QuickReasons({ reasons, onPick }: { reasons: readonly string[]; onPick: (reason: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-muted">{t.quickReasonsLabel}</p>
      <div className="flex flex-wrap gap-2">
        {reasons.map((reason) => (
          <Button
            key={reason}
            type="button"
            variant="outline"
            size="sm"
            className="h-auto py-1.5 text-left whitespace-normal"
            onClick={() => onPick(reason)}
          >
            {reason}
          </Button>
        ))}
      </div>
    </div>
  );
}
