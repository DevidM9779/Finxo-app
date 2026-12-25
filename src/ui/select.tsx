import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * The browser's own select, styled like `Input`: 44px tall, 16px text so iOS doesn't zoom on focus.
 * Safari only respects the height without its native appearance, so the arrow is drawn here.
 */
export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select
        data-slot="select"
        className={cn(
          'flex min-h-11 w-full min-w-0 appearance-none rounded-md border border-input bg-background py-1 pr-10 pl-3 text-base text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        {...props}
      />
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="pointer-events-none absolute inset-y-0 right-3 my-auto size-4 fill-none stroke-muted-foreground stroke-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}
