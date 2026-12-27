import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSavedMessage } from '@/lib/useSavedMessage';
import { SavedMessage } from '@/ui/saved-message';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A screen with one row. The row is gone when `items` is empty. */
function Screen({ items, sheetIsOpen = false }: { items: string[]; sheetIsOpen?: boolean }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savedMessage = useSavedMessage({ headingRef, sheetIsOpen, content: items });
  return (
    <>
      <h2 ref={headingRef} tabIndex={-1}>
        Heading
      </h2>
      {items.map((item) => (
        <button key={item}>{item}</button>
      ))}
      <button onClick={savedMessage.show}>Show</button>
      <button onClick={savedMessage.hide}>Hide</button>
      <SavedMessage isShown={savedMessage.isShown} />
    </>
  );
}

const status = () => screen.getByRole('status');
const button = (name: string) => screen.getByRole('button', { name });
/** Without moving the focus, unlike a real click. */
const press = (name: string) => {
  act(() => {
    button(name).click();
  });
};

describe('useSavedMessage', () => {
  it('shows the message after a save, for 4 seconds', () => {
    render(<Screen items={['Rent']} />);
    expect(status()).toBeEmptyDOMElement();
    press('Show');
    expect(status()).toHaveTextContent('Saved on this device.');
    act(() => {
      vi.advanceTimersByTime(3_999);
    });
    expect(status()).toHaveTextContent('Saved on this device.');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(status()).toBeEmptyDOMElement();
  });

  it('can be hidden sooner, so that the next one is announced again', () => {
    render(<Screen items={['Rent']} />);
    press('Show');
    press('Hide');
    expect(status()).toBeEmptyDOMElement();
  });

  it('leaves the focus where it is when that still exists', () => {
    render(<Screen items={['Rent']} />);
    button('Rent').focus();
    press('Show');
    expect(button('Rent')).toHaveFocus();
  });

  it('moves the focus to the heading when the focused element is gone (EC-27)', () => {
    const { rerender } = render(<Screen items={['Rent']} />);
    button('Rent').focus();
    press('Show');
    rerender(<Screen items={[]} />);
    expect(screen.getByRole('heading', { name: 'Heading' })).toHaveFocus();
  });

  it('does not take the focus while a sheet is open, or without a save', () => {
    const { rerender } = render(<Screen items={['Rent']} />);
    rerender(<Screen items={[]} />);
    expect(document.body).toHaveFocus();
    press('Show');
    act(() => {
      screen.getByRole('heading', { name: 'Heading' }).blur();
    });
    rerender(<Screen items={[]} sheetIsOpen />);
    expect(document.body).toHaveFocus();
  });
});
