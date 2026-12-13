import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#1D4ED8] text-white hover:bg-[#1E40AF] shadow-2xs border-transparent',
  secondary: 'bg-[#0B1E3D] text-white hover:bg-[#07142B] shadow-2xs border-transparent',
  outline: 'bg-white text-[#1D4ED8] border-[#CBD5E1] hover:border-[#1D4ED8] hover:bg-[#EFF6FF]',
  ghost: 'bg-transparent text-[#0B1E3D]/80 border-transparent hover:bg-[#EFF6FF] hover:text-[#0B1E3D]',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 shadow-2xs border-transparent',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
  lg: 'h-10 px-5 text-sm',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg border font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-uai-royal/30 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
        VARIANT_STYLES[variant],
        SIZE_STYLES[size],
        className
      )}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}
