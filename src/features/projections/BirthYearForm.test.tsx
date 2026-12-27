import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '@/db/database';
import { profileRepository } from '@/db/profileRepository';
import { BirthYearForm } from '@/features/projections/BirthYearForm';
import { sampleProfile } from '@/schemas/__fixtures__/profile';
import { FinancialProfileSchema, type FinancialProfile } from '@/schemas/profile';

const withoutBirthYear: FinancialProfile = FinancialProfileSchema.parse({
  ...sampleProfile,
  birthYear: undefined,
});

beforeEach(async () => {
  await db.profiles.clear();
  await profileRepository.save(withoutBirthYear);
});

const open = () => {
  render(<BirthYearForm profile={withoutBirthYear} />);
  return userEvent.setup();
};

const birthYear = () => screen.getByRole('textbox', { name: 'Birth year' });

describe('BirthYearForm (AC-17)', () => {
  it('asks for an empty birth year and a target age of 67', () => {
    open();
    expect(
      screen.getByText(
        'When were you born? Finxo projects until the year you reach your target age.',
      ),
    ).toBeInTheDocument();
    expect(birthYear()).toHaveValue('');
    const age = screen.getByRole('textbox', { name: 'Target age' });
    expect(age).toHaveValue('67');
    expect(age).toHaveAccessibleDescription(
      "For example the age at which you'd like to stop working.",
    );
  });

  it('stores the birth year and keeps everything else', async () => {
    const user = open();
    await user.type(birthYear(), '1986');
    await user.click(screen.getByRole('button', { name: 'Show my future' }));
    await waitFor(async () => {
      expect(await profileRepository.load()).toEqual({ ...withoutBirthYear, birthYear: 1986 });
    });
  });

  it('says what is wrong next to the field, and stores nothing', async () => {
    const user = open();
    await user.type(birthYear(), '86');
    await user.click(screen.getByRole('button', { name: 'Show my future' }));
    expect(await screen.findByText('Enter a year from 1900 to 2026, like 1986.')).toBeVisible();
    expect(birthYear()).toBeInvalid();
    expect(await profileRepository.load()).toEqual(withoutBirthYear);
  });
});
