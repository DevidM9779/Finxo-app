import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useCurrentMonth } from '@/lib/useCurrentMonth';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 23, 59) });
});
afterEach(() => {
  vi.useRealTimers();
});

function Month() {
  return <p>{useCurrentMonth()}</p>;
}

it('is the calendar month on this device, and follows when the user comes back to the tab', () => {
  const { unmount } = render(<Month />);
  expect(screen.getByText('2026-12')).toBeInTheDocument();
  vi.setSystemTime(new Date(2027, 0, 1, 8, 0));
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(screen.getByText('2027-01')).toBeInTheDocument();
  unmount();
});
