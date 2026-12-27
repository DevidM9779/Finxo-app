import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { useProjectionStore } from '@/features/projections/projectionStore';
import { ViewToggle } from '@/features/projections/ViewToggle';

beforeEach(() => {
  useProjectionStore.setState(useProjectionStore.getInitialState());
});

describe('ViewToggle (AC-22)', () => {
  it("starts on Today's dollars, says what each means, and switches the view", async () => {
    render(<ViewToggle />);
    const todays = screen.getByRole('radio', { name: "Today's dollars" });
    const nominal = screen.getByRole('radio', { name: 'Nominal' });
    expect(todays).toBeChecked();
    expect(screen.getByText('What the money could buy today.')).toBeInTheDocument();

    await userEvent.click(nominal);

    expect(nominal).toBeChecked();
    expect(useProjectionStore.getState().view).toBe('nominal');
    expect(
      screen.getByText('The actual dollar amounts in that year, when prices could be higher.'),
    ).toBeInTheDocument();
  });

  it('has 44px rows (AC-29)', () => {
    render(<ViewToggle />);
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio.closest('label')).toHaveClass('min-h-11');
    }
  });
});
