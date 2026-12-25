import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { centsToDollarString, type Cents } from '@/engine/money';
import { FILING_STATUS_NAMES } from '@/features/sankey/nodeNames';
import { saveEdit } from '@/features/sankey/saveEdit';
import { dollarInput } from '@/lib/dollarInput';
import { bpsToPercentString, parsePercent } from '@/lib/percent';
import type { Assumptions, FinancialProfile } from '@/schemas/profile';
import {
  FilingStatusSchema,
  StateTaxRateBpsSchema,
  type TaxComponent,
  type TaxOverrides,
} from '@/schemas/tax';
import { Button } from '@/ui/button';
import { DollarField } from '@/ui/dollar-field';
import { Input } from '@/ui/input';
import { Label } from '@/ui/label';
import { Select } from '@/ui/select';

const TaxFormSchema = z.object({
  filingStatus: FilingStatusSchema,
  stateTaxRateBps: z.string().transform((value, ctx) => {
    const rate = StateTaxRateBpsSchema.safeParse(parsePercent(value));
    if (!rate.success) {
      ctx.addIssue({ code: 'custom', message: 'Enter a percentage from 0 to 20, like 5.25.' });
      return z.NEVER;
    }
    return rate.data;
  }),
  /** An empty field means "use the estimate", which is not the same as 0 (EC-7). */
  taxOverride: z.string().transform((value, ctx) => {
    if (value.trim() === '') {
      return null;
    }
    const amount = dollarInput.safeParse(value);
    if (!amount.success) {
      for (const { message } of amount.error.issues) {
        ctx.addIssue({ code: 'custom', message });
      }
      return z.NEVER;
    }
    return amount.data;
  }),
});
type TaxSettings = z.output<typeof TaxFormSchema>;

/** The TaxOverrides with one of them replaced, or removed when `amount` is `null`. */
function withOverride(
  overrides: TaxOverrides,
  component: TaxComponent,
  amount: Cents | null,
): TaxOverrides {
  const others = Object.entries(overrides).filter(([key]) => key !== component);
  return Object.fromEntries(amount === null ? others : [...others, [component, amount]]);
}

/**
 * Edits what the tax estimate is based on: the FilingStatus, the state tax rate and, in the sheet of
 * one tax, its TaxOverride. Only the fields the user changed are written.
 */
export function TaxForm({
  assumptions: storedAssumptions,
  component,
  onSaved,
}: {
  assumptions: Assumptions;
  /** The tax whose TaxOverride can be edited. Missing in the general tax settings. */
  component?: TaxComponent | undefined;
  onSaved: () => void;
}) {
  const id = useId();
  // As they were when the sheet opened: see AmountsForm.
  const [assumptions] = useState(storedAssumptions);
  const override = (component && assumptions.taxOverrides[component]) ?? null;
  const [problem, setProblem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof TaxFormSchema>, unknown, TaxSettings>({
    resolver: zodResolver(TaxFormSchema),
    defaultValues: {
      filingStatus: assumptions.filingStatus,
      stateTaxRateBps: bpsToPercentString(assumptions.stateTaxRateBps),
      taxOverride: override === null ? '' : centsToDollarString(override),
    },
  });

  const onSubmit = async ({ filingStatus, stateTaxRateBps, taxOverride }: TaxSettings) => {
    setProblem(null);
    const reason = await saveEdit((profile): FinancialProfile => {
      const current = profile.assumptions;
      return {
        ...profile,
        assumptions: {
          ...current,
          filingStatus:
            filingStatus === assumptions.filingStatus ? current.filingStatus : filingStatus,
          stateTaxRateBps:
            stateTaxRateBps === assumptions.stateTaxRateBps
              ? current.stateTaxRateBps
              : stateTaxRateBps,
          taxOverrides:
            component === undefined || taxOverride === override
              ? current.taxOverrides
              : withOverride(current.taxOverrides, component, taxOverride),
        },
      };
    });
    if (reason === null) {
      onSaved();
    } else {
      setProblem(reason);
    }
  };

  const rateError = errors.stateTaxRateBps?.message;
  return (
    <form
      noValidate
      aria-label="Edit tax settings"
      className="flex flex-col gap-4"
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
    >
      {component ? (
        <DollarField
          label="Your own monthly amount"
          hint="Leave it empty to use the estimate."
          registration={register('taxOverride')}
          error={errors.taxOverride}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-status`}>Filing status</Label>
        <Select id={`${id}-status`} {...register('filingStatus')}>
          {FilingStatusSchema.options.map((status) => (
            <option key={status} value={status}>
              {FILING_STATUS_NAMES[status]}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-rate`}>State tax rate</Label>
        <div className="relative">
          <Input
            id={`${id}-rate`}
            inputMode="decimal"
            autoComplete="off"
            className="pr-8"
            aria-invalid={rateError ? true : undefined}
            aria-describedby={rateError ? `${id}-rate-error` : undefined}
            {...register('stateTaxRateBps')}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground"
          >
            %
          </span>
        </div>
        {rateError ? (
          <p id={`${id}-rate-error`} className="text-sm text-destructive">
            {rateError}
          </p>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <Button type="submit" disabled={isSubmitting} className="w-full">
        Save
      </Button>
    </form>
  );
}
