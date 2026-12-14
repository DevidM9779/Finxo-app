import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/** Form label (shadcn/ui styling on a native <label>). */
export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn('text-base leading-none font-medium select-none', className)}
      {...props}
    />
  );
}
