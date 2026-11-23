import { Button } from "@/components/ui/button";

export function Pager({ offset, limit, count, onChange }: { offset: number; limit: number; count: number; onChange: (offset: number) => void }) {
  if (count <= limit) return null;
  return (
    <div className="flex items-center justify-between border-t px-3 pt-3 text-sm text-muted-foreground">
      <span>{offset + 1}–{Math.min(offset + limit, count)} of {count}</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>Previous</Button>
        <Button variant="outline" size="sm" disabled={offset + limit >= count} onClick={() => onChange(offset + limit)}>Next</Button>
      </div>
    </div>
  );
}
