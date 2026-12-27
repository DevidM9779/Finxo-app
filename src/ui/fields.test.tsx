import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useForm, type FieldError } from 'react-hook-form';
import { describe, expect, it, vi } from 'vitest';

import { PercentField } from '@/ui/percent-field';
import { SelectField } from '@/ui/select-field';
import { TextField } from '@/ui/text-field';

const wrong: FieldError = { type: 'custom', message: 'That is not right.' };
const options = [
  { value: 'auto', label: 'Auto loan' },
  { value: 'student', label: 'Student loan' },
];

/** All three fields in one form. Submitting reports the values. */
function Fields({
  error,
  hint,
  onValues,
}: {
  error?: FieldError;
  hint?: string;
  onValues?: (values: unknown) => void;
}) {
  const { register, handleSubmit } = useForm({
    defaultValues: { name: '', apr: '6', type: '' },
  });
  const shared = { hint, error };
  return (
    <form onSubmit={(event) => void handleSubmit((values) => onValues?.(values))(event)}>
      <TextField label="Name" placeholder="Mortgage" registration={register('name')} {...shared} />
      <PercentField label="APR" registration={register('apr')} {...shared} />
      <SelectField
        label="Type"
        placeholder="Choose a type"
        options={options}
        registration={register('type')}
        {...shared}
      />
      <button type="submit">Save</button>
    </form>
  );
}

const nameField = () => screen.getByRole('textbox', { name: 'Name' });
const aprField = () => screen.getByRole('textbox', { name: 'APR' });
const typeField = () => screen.getByRole('combobox', { name: 'Type' });
const fields = () => [nameField(), aprField(), typeField()];

describe('TextField, PercentField and SelectField', () => {
  it('have their label as the name, and are at least 44px tall (AC-28)', () => {
    render(<Fields />);
    for (const field of fields()) {
      // jsdom has no layout, so this checks the class for 44px.
      expect(field).toHaveClass('min-h-11');
      expect(field).not.toHaveAccessibleDescription();
      expect(field).toBeValid();
    }
  });

  it('describe themselves with the hint and the error', () => {
    render(<Fields hint="A hint." error={wrong} />);
    for (const field of fields()) {
      expect(field).toHaveAccessibleDescription('A hint. That is not right.');
      expect(field).toBeInvalid();
    }
  });

  it('report what was typed and chosen', async () => {
    const user = userEvent.setup();
    const onValues = vi.fn();
    render(<Fields onValues={onValues} />);
    expect(nameField()).toHaveAttribute('placeholder', 'Mortgage');
    expect(typeField()).toHaveDisplayValue('Choose a type');
    await user.type(nameField(), 'Home loan');
    await user.clear(aprField());
    await user.type(aprField(), '5.25');
    await user.selectOptions(typeField(), 'Student loan');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onValues).toHaveBeenCalledWith({ name: 'Home loan', apr: '5.25', type: 'student' });
  });

  it('do not offer the placeholder of a select as a choice', () => {
    render(<Fields />);
    expect(screen.getByRole('option', { name: 'Choose a type' })).toBeDisabled();
  });
});
