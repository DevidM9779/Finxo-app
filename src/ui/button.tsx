import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

const VARIANTS = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
  secondary: 'border border-input bg-background text-foreground hover:bg-muted',
};

/** A button (shadcn/ui new-york styling), primary by default. At least 44px tall for touch. */
export function Button({
  className,
  type = 'button',
  variant = 'primary',
  ...props
}: ComponentProps<'button'> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-base font-medium whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
