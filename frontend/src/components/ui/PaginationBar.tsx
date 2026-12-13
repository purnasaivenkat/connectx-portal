import { Button } from './Button';

export function PaginationBar({
  total,
  page,
  pageSize = 25,
  onPageChange,
  itemLabel = 'items',
}: {
  total: number;
  page: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}) {
  if (total <= pageSize) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, total);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-uai-border bg-uai-canvas/60 px-4 py-2.5 text-xs text-slate-600">
      <span>
        Showing {start}–{end} of {total} {itemLabel}
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          Previous
        </Button>
        <span className="font-semibold text-uai-navy">
          Page {safePage} / {totalPages}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
