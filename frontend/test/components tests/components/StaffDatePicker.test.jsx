import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../../src/api/slots.js', () => ({
  todayInHut: vi.fn(() => '2026-11-18'), // Wednesday in week of 2026-11-16..2026-11-22
}));

import StaffDatePicker from '../../../src/components/StaffDatePicker.jsx';

describe('StaffDatePicker Component Tests', () => {
  it('should render trigger button with formatted date value correctly', () => {
    render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={() => {}}
        ariaLabel="Filter date"
      />
    );

    const triggerButton = screen.getByRole('button', { name: /filter date: 15\/11\/2026/i });
    expect(triggerButton).toBeInTheDocument();
  });

  it('should open the calendar dialog when clicked, show month title, and highlight today', async () => {
    const user = userEvent.setup();
    render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={() => {}}
      />
    );

    const triggerButton = screen.getByRole('button', { name: /choose a date/i });
    await user.click(triggerButton);

    const dialog = screen.getByRole('dialog', { name: /select a date/i });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('November 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /18 Nov 2026/i })).toHaveClass('today');
  });

  it('should allow navigating months using previous and next arrow buttons and sync month on reopen', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={() => {}}
      />
    );

    await user.click(screen.getByRole('button', { name: /choose a date/i }));
    expect(screen.getByText('November 2026')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /previous month/i }));
    expect(screen.getByText('October 2026')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /next month/i }));
    expect(screen.getByText('November 2026')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    rerender(
      <StaffDatePicker
        id="date-picker"
        value="2026-12-05"
        onChange={() => {}}
      />
    );

    await user.click(screen.getByRole('button', { name: /filter date|choose a date/i }));
    expect(screen.getByText('December 2026')).toBeInTheDocument();
  });

  it('should trigger onChange with selected date and close calendar when clicking a day', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();

    render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={handleChange}
      />
    );

    await user.click(screen.getByRole('button', { name: /choose a date/i }));

    const dayButton = screen.getByRole('button', { name: /20 Nov 2026/i });
    await user.click(dayButton);

    expect(handleChange).toHaveBeenCalledWith('2026-11-20');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should trigger onChange with today date when clicking the "Today" footer button', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();

    render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-10"
        onChange={handleChange}
      />
    );

    await user.click(screen.getByRole('button', { name: /choose a date/i }));

    const todayButton = screen.getByRole('button', { name: /^today$/i });
    await user.click(todayButton);

    expect(handleChange).toHaveBeenCalledWith('2026-11-18');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should disable days prior to the min date restriction', async () => {
    const user = userEvent.setup();
    render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={() => {}}
        min="2026-11-15"
      />
    );

    await user.click(screen.getByRole('button', { name: /choose a date/i }));

    const pastDayButton = screen.getByRole('button', { name: /14 Nov 2026/i });
    expect(pastDayButton).toBeDisabled();

    const validDayButton = screen.getByRole('button', { name: /15 Nov 2026/i });
    expect(validDayButton).not.toBeDisabled();
  });

  it('should not open when disabled prop is true', async () => {
    render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={() => {}}
        disabled={true}
      />
    );

    const triggerButton = screen.getByRole('button');
    expect(triggerButton).toBeDisabled();

    await userEvent.click(triggerButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should show placeholder when value is empty, keep open on inside click, and close on Escape or outside pointerdown', async () => {
    const user = userEvent.setup();

    render(
      <div>
        <span data-testid="outside">Outside element</span>
        <StaffDatePicker id="date-picker" value="" onChange={() => {}} />
      </div>
    );

    const triggerButton = screen.getByRole('button', { name: /choose a date: choose a date/i });
    await user.click(triggerButton);
    const dialog = screen.getByRole('dialog', { name: /select a date/i });
    expect(dialog).toBeInTheDocument();

    // Pointerdown inside dialog keeps it open
    await user.pointer({ target: dialog, keys: '[MouseLeft]' });
    expect(screen.getByRole('dialog', { name: /select a date/i })).toBeInTheDocument();

    // Close with Escape and return focus to trigger
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(triggerButton).toHaveFocus();

    // Reopen and close with outside pointerdown
    await user.click(triggerButton);
    expect(screen.getByRole('dialog', { name: /select a date/i })).toBeInTheDocument();

    await user.pointer({ target: screen.getByTestId('outside'), keys: '[MouseLeft]' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should apply above placement when preferredPlacement is "above" or space below is tight', async () => {
    const user = userEvent.setup();

    const { rerender } = render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={() => {}}
        preferredPlacement="above"
      />
    );

    await user.click(screen.getByRole('button', { name: /choose a date/i }));
    expect(screen.getByRole('dialog')).toHaveClass('staff-calendar--above');

    await user.keyboard('{Escape}');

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

    rerender(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={() => {}}
        preferredPlacement="auto"
      />
    );

    await user.click(screen.getByRole('button', { name: /choose a date/i }));
    expect(screen.getByRole('dialog')).toHaveClass('staff-calendar--above');

    vi.restoreAllMocks();
  });

  it('should disable the Today button when today is before min and mark outside-month days', async () => {
    const user = userEvent.setup();

    render(
      <StaffDatePicker
        id="date-picker"
        value="2026-11-15"
        onChange={() => {}}
        min="2026-11-25"
      />
    );

    await user.click(screen.getByRole('button', { name: /choose a date/i }));

    expect(screen.getByRole('button', { name: /^today$/i })).toBeDisabled();

    const outsideDay = screen.getByRole('button', { name: /31 Oct 2026/i });
    expect(outsideDay).toHaveClass('outside');
  });

  it('should support week selectionMode with empty value, day click, focus return, and "This week" button', async () => {
    const handleChange = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(
      <StaffDatePicker
        id="week-picker"
        value=""
        onChange={handleChange}
        selectionMode="week"
        ariaLabel="Target week"
      />
    );

    const trigger = screen.getByRole('button', { name: /target week: choose a week/i });
    expect(trigger).toBeInTheDocument();

    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: /select a week/i })).toBeInTheDocument();

    // A whole week is one selectable control; today is not individually outlined.
    expect(screen.getByRole('dialog').querySelector('.staff-calendar-week-row .today')).toBeNull();
    await user.click(screen.getByRole('button', { name: /16 Nov 2026.*22 Nov 2026/i }));
    expect(handleChange).toHaveBeenCalledWith('2026-11-16');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Rerender with selected Monday value and test "This week" button
    rerender(
      <StaffDatePicker
        id="week-picker"
        value="2026-11-16"
        onChange={handleChange}
        selectionMode="week"
        ariaLabel="Target week"
      />
    );

    await user.click(screen.getByRole('button', { name: /target week/i }));
    // The trigger now shows the same range, so look inside the calendar.
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /16 Nov 2026.*22 Nov 2026/i })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /this week/i }));
    expect(handleChange).toHaveBeenLastCalledWith('2026-11-16');
  });
});