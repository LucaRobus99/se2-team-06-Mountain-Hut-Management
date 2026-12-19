import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StaffTimePicker from '../../../src/components/StaffTimePicker.jsx';

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('StaffTimePicker Component Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerHeight', {
      value: 800,
      writable: true,
      configurable: true,
    });
  });

  it('should render trigger button with formatted time value and accessibility attributes correctly', () => {
    render(
      <>
        <span id="time-hint">Choose start time</span>
        <StaffTimePicker
          id="time-picker"
          value="14:30"
          onChange={() => {}}
          label="Select time"
          required
          invalid
          describedBy="time-hint"
        />
      </>
    );

    const triggerButton = screen.getByRole('button', { name: /select time/i });
    expect(triggerButton).toBeInTheDocument();
    expect(triggerButton).toHaveAttribute('id', 'time-picker');
    expect(triggerButton).toHaveAttribute('aria-required', 'true');
    expect(triggerButton).toHaveAttribute('aria-invalid', 'true');
    expect(triggerButton).toHaveAttribute('aria-describedby', 'time-hint');
    expect(screen.getByText('14:30')).toBeInTheDocument();
  });

  it('should render placeholder when value is empty and placeholder prop is provided', () => {
    render(
      <StaffTimePicker
        id="time-picker"
        value=""
        onChange={() => {}}
        label="Select time"
        placeholder="Pick a time"
      />
    );

    const placeholderEl = screen.getByText('Pick a time');
    expect(placeholderEl).toHaveClass('ea-value--empty');
    expect(screen.queryByText('12:00')).not.toBeInTheDocument();
  });

  it('should open the time picker dialog when clicked and show columns', async () => {
    const user = userEvent.setup();
    render(
      <StaffTimePicker
        id="time-picker"
        value="14:30"
        onChange={() => {}}
        label="Select time"
      />
    );

    const triggerButton = screen.getByRole('button', { name: /select time/i });
    await user.click(triggerButton);

    const dialog = screen.getByRole('dialog', { name: /select time picker/i });
    expect(dialog).toBeInTheDocument();
    expect(dialog).not.toHaveClass('staff-time-panel--above');

    expect(screen.getByRole('listbox', { name: /hours/i })).toBeInTheDocument();
    expect(screen.getByRole('listbox', { name: /minutes/i })).toBeInTheDocument();
  });

  it('should trigger onChange with updated hour when clicking an hour option', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();

    render(
      <StaffTimePicker
        id="time-picker"
        value="14:30"
        onChange={handleChange}
        label="Select time"
      />
    );

    await user.click(screen.getByRole('button', { name: /select time/i }));

    const hoursListbox = screen.getByRole('listbox', { name: /hours/i });
    const hourOption = within(hoursListbox).getByRole('option', { name: /^16$/ });
    await user.click(hourOption);

    expect(handleChange).toHaveBeenCalledWith('16:30');
  });

  it('should trigger onChange with updated minute when clicking a minute option', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();

    render(
      <StaffTimePicker
        id="time-picker"
        value="14:30"
        onChange={handleChange}
        label="Select time"
      />
    );

    await user.click(screen.getByRole('button', { name: /select time/i }));

    const minutesListbox = screen.getByRole('listbox', { name: /minutes/i });
    const minuteOption = within(minutesListbox).getByRole('option', { name: /^45$/ });
    await user.click(minuteOption);

    expect(handleChange).toHaveBeenCalledWith('14:45');
  });

  it('should close the picker when clicking the "Done" button', async () => {
    const user = userEvent.setup();
    render(
      <StaffTimePicker
        id="time-picker"
        value="14:30"
        onChange={() => {}}
        label="Select time"
      />
    );

    await user.click(screen.getByRole('button', { name: /select time/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const doneButton = screen.getByRole('button', { name: /done/i });
    await user.click(doneButton);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should not open when disabled prop is true', async () => {
    render(
      <StaffTimePicker
        id="time-picker"
        value="14:30"
        onChange={() => {}}
        label="Select time"
        disabled={true}
      />
    );

    const triggerButton = screen.getByRole('button', { name: /select time/i });
    expect(triggerButton).toBeDisabled();

    fireEvent.click(triggerButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should default to 12:00 when value is empty or invalid', () => {
    render(
      <StaffTimePicker
        id="time-picker"
        value="invalid"
        onChange={() => {}}
        label="Select time"
      />
    );

    expect(screen.getByText('12:00')).toBeInTheDocument();
  });

  it('should handle Escape, non-Escape keys, and inside vs outside pointerdown when open', async () => {
    const user = userEvent.setup();

    render(
      <div>
        <span data-testid="outside">Outside</span>
        <StaffTimePicker
          id="time-picker"
          value="14:30"
          onChange={() => {}}
          label="Select time"
        />
      </div>
    );

    const triggerButton = screen.getByRole('button', { name: /select time/i });
    await user.click(triggerButton);
    const dialog = screen.getByRole('dialog', { name: /select time picker/i });
    expect(dialog).toBeInTheDocument();

    fireEvent.pointerDown(within(dialog).getByText('Hour'));
    expect(screen.getByRole('dialog', { name: /select time picker/i })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Enter' });
    expect(screen.getByRole('dialog', { name: /select time picker/i })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(triggerButton).toHaveFocus();

    await user.click(triggerButton);
    expect(screen.getByRole('dialog', { name: /select time picker/i })).toBeInTheDocument();

    await user.pointer({ target: screen.getByTestId('outside'), keys: '[MouseLeft]' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should adjust scrollTop when list dimensions are available', async () => {
    const user = userEvent.setup();

    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function () {
      return this.classList?.contains('staff-time-list') ? 200 : 32;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function () {
      return this.classList?.contains('staff-time-list') ? 200 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.classList?.contains('staff-time-list')) {
        return { top: 100, bottom: 300, left: 0, right: 80, width: 80, height: 200, x: 0, y: 100, toJSON: () => {} };
      }
      if (this.classList?.contains('is-selected')) {
        return { top: 240, bottom: 272, left: 0, right: 80, width: 80, height: 32, x: 0, y: 240, toJSON: () => {} };
      }
      return { top: 50, bottom: 82, left: 0, right: 120, width: 120, height: 32, x: 0, y: 50, toJSON: () => {} };
    });

    render(
      <StaffTimePicker
        id="time-picker"
        value="14:30"
        onChange={() => {}}
        label="Select time"
      />
    );

    await user.click(screen.getByRole('button', { name: /select time/i }));
    const hoursListbox = screen.getByRole('listbox', { name: /hours/i });
    expect(hoursListbox.scrollTop).not.toBe(0);
  });

  it('should open above when space below is smaller than desired height and smaller than space above, and stay below otherwise', async () => {
    const user = userEvent.setup();

    Object.defineProperty(window, 'innerHeight', { value: 200, configurable: true });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 180,
      bottom: 195,
      left: 0,
      right: 100,
      width: 100,
      height: 15,
      x: 0,
      y: 180,
      toJSON: () => {},
    });

    const { rerender } = render(
      <StaffTimePicker
        id="time-picker"
        value="14:30"
        onChange={() => {}}
        label="Select time"
      />
    );

    await user.click(screen.getByRole('button', { name: /select time/i }));
    expect(screen.getByRole('dialog', { name: /select time picker/i })).toHaveClass(
      'staff-time-panel--above'
    );

    await user.click(screen.getByRole('button', { name: /done/i }));
    Object.defineProperty(window, 'innerHeight', { value: 250, configurable: true });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 120,
      left: 0,
      right: 100,
      width: 100,
      height: 20,
      x: 0,
      y: 100,
      toJSON: () => {},
    });

    rerender(
      <StaffTimePicker
        id="time-picker"
        value="14:30"
        onChange={() => {}}
        label="Select time"
      />
    );

    await user.click(screen.getByRole('button', { name: /select time/i }));
    expect(screen.getByRole('dialog', { name: /select time picker/i })).not.toHaveClass(
      'staff-time-panel--above'
    );
  });
});
