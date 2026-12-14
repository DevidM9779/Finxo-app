import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/** Primary button (shadcn/ui new-york styling). At least 44px tall for touch. */
export function Button({ className, type = 'button', ...props }: ComponentProps<'button'>) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 text-base font-medium whitespace-nowrap text-primary-foreground shadow-xs transition-[color,box-shadow] outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
