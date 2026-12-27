import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm, type FieldError } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';

import { ChoiceField } from '@/ui/choice-field';

const wrong: FieldError = { type: 'custom', message: 'Choose one.' };

function Choice({
  value = '',
  hint,
  error,
  onValues,
}: {
  value?: string;
  hint?: string;
  error?: FieldError;
  onValues?: (values: unknown) => void;
}) {
  const { register, handleSubmit } = useForm({ defaultValues: { payment: value } });
  return (
    <form onSubmit={(event) => void handleSubmit((values) => onValues?.(values))(event)}>
      <ChoiceField
        legend="Payment"
        hint={hint}
        error={error}
        registration={register('payment')}
        options={[
          { value: 'term', label: 'Months left', hint: '25 years is 300 months.' },
          { value: 'payment', label: 'Monthly payment' },
        ]}
      />
      <button type="submit">Save</button>
    </form>
  );
}

const radio = (name: string) => screen.getByRole('radio', { name });

describe('ChoiceField', () => {
  it('is a group with a legend, and each choice can have a hint', () => {
    render(<Choice />);
    expect(screen.getByRole('group', { name: 'Payment' })).not.toHaveAccessibleDescription();
    expect(radio('Months left')).toHaveAccessibleDescription('25 years is 300 months.');
    expect(radio('Monthly payment')).not.toHaveAccessibleDescription();
  });

  it('describes the group with its hint and error', () => {
    render(<Choice hint="See your statement." error={wrong} />);
    expect(screen.getByRole('group', { name: 'Payment' })).toHaveAccessibleDescription(
      'See your statement. Choose one.',
    );
  });

  it('has nothing selected without a value, and the stored choice with one', () => {
    const { unmount } = render(<Choice />);
    expect(radio('Months left')).not.toBeChecked();
    expect(radio('Monthly payment')).not.toBeChecked();
    unmount();
    render(<Choice value="payment" />);
    expect(radio('Monthly payment')).toBeChecked();
  });

  it('selects with a tap anywhere on a row, which is at least 44px tall (AC-28)', async () => {
    const user = userEvent.setup();
    const onValues = vi.fn();
    render(<Choice onValues={onValues} />);
    // jsdom has no layout, so this checks the class for 44px.
    expect(radio('Months left').closest('label')).toHaveClass('min-h-11');
    await user.click(screen.getByText('25 years is 300 months.'));
    expect(radio('Months left')).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onValues).toHaveBeenCalledWith({ payment: 'term' });
  });

  it('moves the choice with the arrow keys', async () => {
    const user = userEvent.setup();
    const onValues = vi.fn();
    render(<Choice value="term" onValues={onValues} />);
    await user.tab();
    expect(radio('Months left')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(radio('Monthly payment')).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onValues).toHaveBeenCalledWith({ payment: 'payment' });
  });
});
