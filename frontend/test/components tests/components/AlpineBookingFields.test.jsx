import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  AlpineDatePicker,
  AlpineMealSelect,
  MEAL_OPTIONS,
} from '../../../src/components/AlpineBookingFields.jsx';

describe('AlpineBookingFields Component Tests', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-15T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('AlpineDatePicker', () => {
    it('should render the date picker with formatted date value correctly', () => {
      render(<AlpineDatePicker id="date-picker" value="2026-11-15" onChange={() => {}} />);

      const trigger = screen.getByRole('button', { name: /date:/i });
      expect(trigger).toBeInTheDocument();
      expect(screen.getByText('Sun, 15 Nov 2026')).toBeInTheDocument();
      expect(screen.getByText('15 Nov 2026')).toBeInTheDocument();
      expect(screen.getByText('15 Nov')).toBeInTheDocument();
    });

    it('should render placeholder text when value is empty or an impossible calendar date', () => {
      const { rerender } = render(
        <AlpineDatePicker id="date-picker" value="" onChange={() => {}} />
      );
      expect(screen.getAllByText('Choose a date').length).toBeGreaterThan(0);

      rerender(<AlpineDatePicker id="date-picker" value="2026-02-30" onChange={() => {}} />);
      expect(screen.getAllByText('Choose a date').length).toBeGreaterThan(0);
    });

    it('should default to current date on toggle when value and minDate are absent', async () => {
      const user = userEvent.setup();
      render(<AlpineDatePicker id="date-picker" value="" onChange={() => {}} />);

      await user.click(screen.getByRole('button', { name: /date:/i }));
      expect(screen.getByRole('dialog', { name: /choose a date/i })).toBeInTheDocument();
      expect(screen.getByText('November 2026')).toBeInTheDocument();
    });

    it('should open the calendar popup when clicked and allow selecting a date', async () => {
      const handleChange = vi.fn();
      const user = userEvent.setup();

      render(
        <AlpineDatePicker
          id="date-picker"
          value="2026-11-15"
          onChange={handleChange}
          minDate="2026-11-01"
        />
      );

      const trigger = screen.getByRole('button', { name: /date:/i });
      await user.click(trigger);

      const dialog = screen.getByRole('dialog', { name: /choose a date/i });
      expect(dialog).toBeInTheDocument();
      expect(screen.getByText('November 2026')).toBeInTheDocument();

      const dayButton = screen.getByRole('button', { name: /20 November 2026/i });
      await user.click(dayButton);

      expect(handleChange).toHaveBeenCalledWith('2026-11-20');
    });

    it('should focus the minimum enabled day when opening a month matching minDate without matching value', async () => {
      const user = userEvent.setup();
      render(
        <AlpineDatePicker
          id="date-picker"
          value=""
          minDate="2026-12-10"
          onChange={() => {}}
        />
      );

      await user.click(screen.getByRole('button', { name: /date:/i }));
      expect(screen.getByText('December 2026')).toBeInTheDocument();

      const minDayBtn = screen.getByRole('button', { name: /10 December 2026/i });
      await waitFor(() => expect(minDayBtn).toHaveFocus());
    });

    it('should navigate between months using arrow buttons', async () => {
      const user = userEvent.setup();
      render(
        <AlpineDatePicker
          id="date-picker"
          value="2026-11-15"
          onChange={() => {}}
          minDate="2026-01-01"
        />
      );

      await user.click(screen.getByRole('button', { name: /date:/i }));
      expect(screen.getByText('November 2026')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /previous month/i }));
      expect(screen.getByText('October 2026')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /next month/i }));
      expect(screen.getByText('November 2026')).toBeInTheDocument();
    });

    it('should disable the previous month arrow when minDate restricts going back further', async () => {
      const user = userEvent.setup();
      render(
        <AlpineDatePicker
          id="date-picker"
          value="2026-11-15"
          onChange={() => {}}
          minDate="2026-11-01"
        />
      );

      await user.click(screen.getByRole('button', { name: /date:/i }));
      expect(screen.getByText('November 2026')).toBeInTheDocument();

      const prevButton = screen.getByRole('button', { name: /previous month/i });
      expect(prevButton).toBeDisabled();
    });

    it('should disable days prior to minDate', async () => {
      const user = userEvent.setup();
      render(
        <AlpineDatePicker
          id="date-picker"
          value="2026-11-15"
          onChange={() => {}}
          minDate="2026-11-15"
        />
      );

      await user.click(screen.getByRole('button', { name: /date:/i }));

      const pastDayButton = screen.getByRole('button', { name: /14 November 2026/i });
      expect(pastDayButton).toBeDisabled();

      const validDayButton = screen.getByRole('button', { name: /15 November 2026/i });
      expect(validDayButton).not.toBeDisabled();
    });

    it('should not open when disabled prop is true and close if disabled while open', async () => {
      const user = userEvent.setup();
      const { rerender } = render(
        <AlpineDatePicker id="date-picker" value="2026-11-15" onChange={() => {}} disabled={false} />
      );

      const trigger = screen.getByRole('button', { name: /date:/i });
      await user.click(trigger);
      expect(screen.getByRole('dialog', { name: /choose a date/i })).toBeInTheDocument();

      rerender(
        <AlpineDatePicker id="date-picker" value="2026-11-15" onChange={() => {}} disabled={true} />
      );
      expect(trigger).toBeDisabled();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      fireEvent.click(trigger);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('should close the calendar popup when pressing Escape and focus the trigger', async () => {
      const user = userEvent.setup();
      render(<AlpineDatePicker id="date-picker" value="2026-11-15" onChange={() => {}} />);

      const trigger = screen.getByRole('button', { name: /date:/i });
      await user.click(trigger);

      expect(screen.getByRole('dialog', { name: /choose a date/i })).toBeInTheDocument();

      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(trigger).toHaveFocus();
    });

    it('should close the date picker popover when clicking outside', async () => {
      const user = userEvent.setup();
      render(
        <div>
          <button data-testid="outside">Outside Element</button>
          <AlpineDatePicker id="date-picker" value="2026-11-15" onChange={() => {}} />
        </div>
      );

      await user.click(screen.getByRole('button', { name: /date:/i }));
      expect(screen.getByRole('dialog', { name: /choose a date/i })).toBeInTheDocument();

      await user.click(screen.getByTestId('outside'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('AlpineMealSelect', () => {
    it('should render default select state when no value is provided', () => {
      render(<AlpineMealSelect id="meal-select" value="" onChange={() => {}} />);

      const trigger = screen.getByRole('button', { name: /meal:/i });
      expect(trigger).toBeInTheDocument();
      expect(screen.getByText('Select a meal')).toBeInTheDocument();
    });

    it('should correctly display Aperitif label for aperitivo value', () => {
      render(<AlpineMealSelect id="meal-select" value="aperitivo" onChange={() => {}} />);
      expect(screen.getByText('Aperitif')).toBeInTheDocument();
    });

    it('should open listbox and allow selecting a meal option', async () => {
      const handleChange = vi.fn();
      const user = userEvent.setup();

      render(<AlpineMealSelect id="meal-select" value="lunch" onChange={handleChange} />);

      const trigger = screen.getByRole('button', { name: /meal:/i });
      expect(screen.getByText('Lunch')).toBeInTheDocument();

      await user.click(trigger);

      const listbox = screen.getByRole('listbox', { name: /meal/i });
      expect(listbox).toBeInTheDocument();

      const dinnerOption = screen.getByRole('option', { name: /dinner/i });
      await user.click(dinnerOption);

      expect(handleChange).toHaveBeenCalledWith('dinner');
    });

    it('should ignore unrelated keys on trigger and open on ArrowUp focusing selected option', async () => {
      render(<AlpineMealSelect id="meal-select" value="aperitivo" onChange={() => {}} />);

      const trigger = screen.getByRole('button', { name: /meal:/i });
      fireEvent.keyDown(trigger, { key: 'Enter' });
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

      fireEvent.keyDown(trigger, { key: 'ArrowUp' });
      const options = screen.getAllByRole('option');
      expect(options).toHaveLength(MEAL_OPTIONS.length);
      await waitFor(() => expect(options[2]).toHaveFocus());
    });

    it('should open listbox on ArrowDown/ArrowUp and navigate options with arrow, Home, and End keys', async () => {
      render(<AlpineMealSelect id="meal-select" value="" onChange={() => {}} />);

      const trigger = screen.getByRole('button', { name: /meal:/i });
      fireEvent.keyDown(trigger, { key: 'ArrowDown' });

      const options = screen.getAllByRole('option');
      expect(options).toHaveLength(MEAL_OPTIONS.length);

      await waitFor(() => expect(options[0]).toHaveFocus());

      fireEvent.keyDown(options[0], { key: 'ArrowDown' });
      expect(options[1]).toHaveFocus();

      fireEvent.keyDown(options[1], { key: 'ArrowUp' });
      expect(options[0]).toHaveFocus();

      fireEvent.keyDown(options[0], { key: 'ArrowUp' });
      expect(options[options.length - 1]).toHaveFocus();

      fireEvent.keyDown(options[options.length - 1], { key: 'Home' });
      expect(options[0]).toHaveFocus();

      fireEvent.keyDown(options[0], { key: 'End' });
      expect(options[options.length - 1]).toHaveFocus();
    });

    it('should not open when disabled prop is true and close if disabled while open', async () => {
      const user = userEvent.setup();
      const { rerender } = render(
        <AlpineMealSelect id="meal-select" value="lunch" onChange={() => {}} disabled={false} />
      );

      const trigger = screen.getByRole('button', { name: /meal:/i });
      await user.click(trigger);
      expect(screen.getByRole('listbox', { name: /meal/i })).toBeInTheDocument();

      rerender(
        <AlpineMealSelect id="meal-select" value="lunch" onChange={() => {}} disabled={true} />
      );
      expect(trigger).toBeDisabled();
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

      fireEvent.click(trigger);
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
  });
});