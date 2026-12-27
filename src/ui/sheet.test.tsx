import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Sheet } from '@/ui/sheet';

function renderSheet() {
  const onClose = vi.fn();
  // The app runs in StrictMode, which opens, closes and reopens the dialog during development.
  const { unmount } = render(
    <StrictMode>
      <Sheet title="Housing" onClose={onClose}>
        <label>
          Rent <input />
        </label>
      </Sheet>
    </StrictMode>,
  );
  return { onClose, unmount };
}

describe('Sheet', () => {
  it('opens with its title as the accessible name', async () => {
    const { onClose } = renderSheet();
    expect(await screen.findByRole('dialog', { name: 'Housing' })).toHaveAttribute('open');
    expect(screen.getByRole('heading', { name: 'Housing' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes with the Close button, which is at least 44px', async () => {
    const user = userEvent.setup();
    const { onClose } = renderSheet();
    const close = screen.getByRole('button', { name: 'Close' });
    // jsdom has no layout, so this checks the class for 44px.
    expect(close).toHaveClass('size-11');
    await user.click(close);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes with a tap on the backdrop, but not with a tap inside', async () => {
    const user = userEvent.setup();
    const { onClose } = renderSheet();
    await user.click(screen.getByRole('heading', { name: 'Housing' }));
    await user.click(screen.getByLabelText('Rent'));
    expect(onClose).not.toHaveBeenCalled();

    // The browser reports a tap on the backdrop as a tap on the dialog itself.
    await user.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('stays open when a drag that selects text ends on the backdrop', async () => {
    const user = userEvent.setup();
    const { onClose } = renderSheet();
    await user.pointer([
      { keys: '[MouseLeft>]', target: screen.getByLabelText('Rent') },
      { keys: '[/MouseLeft]', target: screen.getByRole('dialog') },
    ]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves closing on Escape to the parent, so that it is never closed and still selected', () => {
    const { onClose } = renderSheet();
    const dialog = screen.getByRole<HTMLDialogElement>('dialog');
    // What browsers send for Escape, before they close the dialog themselves.
    const escape = createEvent('cancel', dialog, { cancelable: true });
    fireEvent(dialog, escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('reports when the browser closes it anyway', async () => {
    const { onClose } = renderSheet();
    // Wait until StrictMode's own closing and reopening is over.
    const dialog = await screen.findByRole<HTMLDialogElement>('dialog');
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      dialog.close();
      await Promise.resolve();
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes the dialog before it is removed, so that the browser restores the focus', () => {
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    const { onClose, unmount } = renderSheet();
    close.mockClear();
    const dialog = screen.getByRole('dialog');
    let wasConnected = false;
    close.mockImplementation(() => {
      wasConnected = dialog.isConnected;
    });
    unmount();
    expect(close).toHaveBeenCalledOnce();
    expect(wasConnected).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    close.mockRestore();
  });
});

describe('Sheet with confirmClose (spec 006, EC-14)', () => {
  async function renderAsking() {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(
      <StrictMode>
        <Sheet title="Housing" onClose={onClose} confirmClose>
          <label>
            Rent <input />
          </label>
        </Sheet>
      </StrictMode>,
    );
    await user.type(screen.getByLabelText('Rent'), '1500');
    return { user, onClose, rerender };
  }

  const dialog = () => screen.getByRole<HTMLDialogElement>('dialog');
  const pressEscape = () => {
    fireEvent(dialog(), createEvent('cancel', dialog(), { cancelable: true }));
  };
  const expectQuestion = () => {
    expect(dialog()).toHaveAccessibleName('Discard your changes?');
    expect(dialog()).toHaveAttribute('open');
    // The safe answer has the focus, and is at least 44px tall.
    expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus();
    for (const name of ['Keep editing', 'Discard']) {
      expect(screen.getByRole('button', { name })).toHaveClass('min-h-11');
    }
    expect(screen.queryByRole('textbox')).toBeNull();
  };

  it('asks when the user taps Close', async () => {
    const { user, onClose } = await renderAsking();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expectQuestion();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks when the user taps the backdrop', async () => {
    const { user, onClose } = await renderAsking();
    await user.click(dialog());
    expectQuestion();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks on Escape, and a second Escape does not answer the question', async () => {
    const { onClose } = await renderAsking();
    pressEscape();
    expectQuestion();
    pressEscape();
    expectQuestion();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes with "Discard"', async () => {
    const { user, onClose } = await renderAsking();
    pressEscape();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('goes back to the same content with "Keep editing"', async () => {
    const { user, onClose } = await renderAsking();
    pressEscape();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(dialog()).toHaveAccessibleName('Housing');
    expect(screen.getByLabelText('Rent')).toHaveValue('1500');
    expect(screen.getByLabelText('Rent')).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens again with the question when the browser closes it by itself', async () => {
    const { onClose } = await renderAsking();
    await act(async () => {
      dialog().close();
      await Promise.resolve();
    });
    expectQuestion();
    expect(onClose).not.toHaveBeenCalled();
  });
});
