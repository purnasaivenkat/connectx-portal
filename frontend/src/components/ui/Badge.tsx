import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'violet';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-uai-canvas text-slate-700 border-slate-200',
  info: 'bg-uai-royal-tint text-uai-royal border-uai-royal/25',
  success: 'bg-uai-green-tint text-uai-green-dark border-uai-green/40',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-rose-50 text-rose-700 border-rose-200',
  violet: 'bg-uai-navy/8 text-uai-navy border-uai-navy/20',
};

export function Badge({
  children,
  variant = 'neutral',
  className,
}: {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
