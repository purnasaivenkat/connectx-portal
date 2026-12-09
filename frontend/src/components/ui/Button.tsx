import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-r from-[#6EA428] to-[#1652A3] text-white hover:from-[#5E8F20] hover:to-[#114184] shadow-xs border-transparent',
  secondary: 'bg-uai-navy text-white hover:bg-uai-navy-deep shadow-xs border-transparent',
  outline: 'bg-white text-uai-royal border-uai-royal/45 hover:border-uai-royal hover:bg-uai-royal-tint/65',
  ghost: 'bg-transparent text-uai-navy/80 border-transparent hover:bg-uai-royal-tint/50 hover:text-uai-navy',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 shadow-xs border-transparent',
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
  className,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg border font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-uai-royal/30 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
        VARIANT_STYLES[variant],
        SIZE_STYLES[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
