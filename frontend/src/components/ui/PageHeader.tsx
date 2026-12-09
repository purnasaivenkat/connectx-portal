import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-1 hidden h-6 w-1 shrink-0 rounded-full bg-uai-green sm:block"
        />
        <div>
          <h1 className="text-xl font-bold tracking-tight text-uai-navy sm:text-2xl">{title}</h1>
          <p className="mt-1 text-sm text-slate-600">{description}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
