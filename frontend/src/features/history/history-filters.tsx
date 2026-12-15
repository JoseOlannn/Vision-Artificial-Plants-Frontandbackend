"use client";

import { useId, useState, type ReactNode } from "react";

export function HistoryFilters({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const filters = useId();
  return (
    <div className="history-filters">
      <button className="button-secondary history-filters-toggle" type="button" aria-controls={filters}
        aria-expanded={open} onClick={() => setOpen(!open)}>
        Filtros{count > 0 && ` (${count})`}
        <span className="workspace-chevron" aria-hidden="true" />
      </button>
      <div id={filters} className="history-filter-panel" data-open={open}>{children}</div>
    </div>
  );
}
