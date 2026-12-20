import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import SlotManagementPage from '../../../src/pages/SlotManagementPage.jsx';

vi.mock('../../../src/utils/bookingList.js', async importOriginal => ({ ...(await importOriginal()), hutNowKey: () => '2026-11-15T08:00' }));
import {
  listStaffSlots,
  createStaffSlot,
  listSlotCatalog,
  createCatalogTable,
  deleteCatalogTable,
  todayInHut,
} from '../../../src/api/slots.js';
import { addSlotMenu } from '../../../src/api/menus.js';

vi.mock('../../../src/api/menus.js', () => ({
  listMenus: vi.fn(async () => []),
  listSlotMenus: vi.fn(async () => ({ menus: [], editable: true })),
  addSlotMenu: vi.fn(async () => ({})),
}));

vi.mock('../../../src/api/slots.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listStaffSlots: vi.fn(),
  createStaffSlot: vi.fn(),
  listSlotCatalog: vi.fn(),
  createCatalogTable: vi.fn(),
  deleteCatalogTable: vi.fn(),
  mealLabel: vi.fn((meal) => (meal ? meal[0].toUpperCase() + meal.slice(1) : '')),
  todayInHut: vi.fn(() => '2026-11-15'),
}));

vi.mock('../../../src/components/SlotConfirmModal.jsx', () => ({
  default: ({ show, onConfirm, onCancel }) =>
    show ? (
      <div role="dialog" aria-label="Confirm slot creation">
        <button type="button" onClick={onConfirm}>Confirm Slot</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    ) : null,
}));

async function selectTimeInPicker(user, triggerName, dialogName, hourText, minuteText) {
  await user.click(screen.getByRole('button', { name: triggerName }));
  const dialog = await screen.findByRole('dialog', { name: dialogName });
  const hoursListbox = within(dialog).getByRole('listbox', { name: /hours/i });
  const minutesListbox = within(dialog).getByRole('listbox', { name: /minutes/i });
  await user.click(within(hoursListbox).getByRole('option', { name: hourText }));
  await user.click(within(minutesListbox).getByRole('option', { name: minuteText }));
  await user.click(within(dialog).getByRole('button', { name: 'Done' }));
}


describe('SlotManagementPage Component Integration Tests', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
    if (!window.matchMedia) {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    createStaffSlot.mockReset();
    createCatalogTable.mockReset();
    deleteCatalogTable.mockReset();
    vi.mocked(addSlotMenu).mockResolvedValue({});
    vi.mocked(todayInHut).mockReturnValue('2026-11-15');
    listStaffSlots.mockResolvedValue({ slots: [] });
    listSlotCatalog.mockResolvedValue({
      tables: [
        { tableId: 1, tableIdentifier: 'T1', seats: 2 },
        { tableId: 2, tableIdentifier: 'T2', seats: 4 },
      ],
      timePatterns: [{ meal: 'dinner', startTime: '19:00', endTime: '21:00' }],
    });
  });

  it('opens only the selected operation and normalizes a selected date to its week', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);

    const daily = screen.getByRole('button', { name: /create a new slot/i });
    const weekly = screen.getByRole('button', { name: /repeat weekly schedule/i });
    expect(daily).toHaveAttribute('aria-expanded', 'false');
    expect(weekly).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('heading', { name: /daily schedule/i })).toBeInTheDocument();

    await user.click(weekly);
    expect(screen.getByRole('heading', { name: /daily schedule/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /choose source week/i }));
    await user.click(screen.getByRole('button', { name: 'This week' }));
    expect(screen.getByRole('button', { name: /choose source week: 9 Nov 2026.*15 Nov 2026/i })).toBeInTheDocument();

    await waitFor(() => expect(listStaffSlots).toHaveBeenCalledTimes(8));
    expect(listStaffSlots).toHaveBeenCalledWith('2026-11-09');
    expect(listStaffSlots).toHaveBeenCalledWith('2026-11-15');

    await user.click(screen.getByRole('button', { name: /choose destination week/i }));
    await user.click(screen.getByRole('button', { name: 'This week' }));
    expect(screen.getByText(/choose a different destination week/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /review weekly copy/i })).toBeDisabled();

    await user.click(daily);
    expect(weekly).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('heading', { name: /daily schedule/i })).toBeInTheDocument();

    await user.click(daily);
    expect(daily).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('heading', { name: /daily schedule/i })).toBeInTheDocument();
  });

  it('shows only the selected weekday and table configuration independent of reservations', async () => {
    const user = userEvent.setup();
    listSlotCatalog.mockResolvedValue({
      tables: [
        { tableId: 1, tableIdentifier: 'T1', seats: 4 },
        { tableId: 2, tableIdentifier: 'T2', seats: 4 },
        { tableId: 3, tableIdentifier: 'T3', seats: 4 },
        { tableId: 4, tableIdentifier: 'Terrace 1', seats: 4 },
      ],
      timePatterns: [],
    });
    listStaffSlots.mockImplementation(async (date) => ({
      slots: date === '2026-11-09' ? [{
        id: 91,
        meal: 'breakfast',
        status: 'available',
        startTime: '09:00',
        endTime: '10:00',
        tables: [
          { tableId: 1, tableIdentifier: 'T1', seats: 4, freeSeats: 4 },
          { tableId: 2, tableIdentifier: 'T2', seats: 4, freeSeats: 2 },
          { tableId: 3, tableIdentifier: 'T3', seats: 4, freeSeats: 0 },
        ],
      }] : [],
    }));

    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /repeat weekly schedule/i }));
    await user.click(screen.getByRole('button', { name: /choose source week/i }));
    await user.click(screen.getByRole('button', { name: 'This week' }));

    expect(await screen.findByText('3 tables included')).toBeInTheDocument();
    expect(screen.getByTitle('T1: Included')).toHaveClass('is-included');
    expect(screen.getByTitle('T2: Included')).toHaveClass('is-included');
    expect(screen.getByTitle('T3: Included')).toHaveClass('is-included');
    expect(screen.queryByText('Terrace 1')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Tuesday, 10 Nov, 0 slots/i }));
    expect(screen.getByText('No slots scheduled')).toBeInTheDocument();
    expect(screen.queryByText('3 tables included')).not.toBeInTheDocument();
  });

  it('should render page headings, load daily schedule slots including off status, and open menu drawer', async () => {
    const user = userEvent.setup();
    listStaffSlots.mockResolvedValueOnce({
      slots: [
        {
          id: 1,
          meal: 'lunch',
          status: 'available',
          startTime: '12:00',
          endTime: '13:00',
          tables: [{ tableId: 10, tableIdentifier: 'T1', seats: 4, freeSeats: 0 }],
        },
        {
          id: 2,
          meal: 'dinner',
          status: 'off',
          startTime: '19:00',
          endTime: '20:00',
          tables: [],
        },
      ],
    });

    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    expect(screen.getByRole('heading', { level: 1, name: /slot management/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /daily schedule/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /create a slot/i })).toBeInTheDocument();

    expect(await screen.findByText('12:00')).toBeInTheDocument();
    expect(screen.getByText('T1: 4')).toBeInTheDocument();
    expect(screen.getByText('Not bookable')).toBeInTheDocument();
    expect(screen.getByText('Full')).toBeInTheDocument();
    expect(screen.getByText(/No tables assigned/i)).toBeInTheDocument();

    const menuButtons = screen.getAllByRole('button', { name: /\+ add menus/i });
    await user.click(menuButtons[0]);
    const closeBtn = await screen.findByRole('button', { name: /close/i });
    await user.click(closeBtn);
    await waitFor(() => expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument());
  });

  it('should show validation errors when creating a table with empty identifier, duplicate name, or a slot in the past', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(await screen.findByRole('button', { name: /define a new table/i }));
    await user.click(screen.getByRole('button', { name: /^create table$/i }));
    expect(await screen.findByText(/enter a table identifier/i)).toBeInTheDocument();
    expect(createCatalogTable).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Table identifier'), 'T1');
    await user.type(screen.getByLabelText('Fixed seats'), '4');
    expect(screen.getByRole('button', { name: /^create table$/i })).toBeDisabled();
    expect(
      screen.getByText(/A table with this identifier already exists\. Select it from the catalog\./i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /close new table form/i }));

    vi.mocked(todayInHut).mockReturnValue('2026-11-20');

    await user.click(screen.getByRole('button', { name: /back/i }));
    await user.click(screen.getByRole('button', { name: /next step/i }));
    expect(await screen.findByText(/choose today or a future date/i)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /confirm slot creation/i })).not.toBeInTheDocument();
  });

  it('should successfully create and toggle a manual slot through confirmation modal flow', async () => {
    const newSlotMock = {
      id: 99,
      date: '2026-11-15',
      meal: 'lunch',
      startTime: '12:00',
      endTime: '13:00',
      tables: [{ tableId: 1, tableIdentifier: 'T1', seats: 2 }],
    };
    createStaffSlot.mockResolvedValueOnce(newSlotMock);

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    const checkbox = await screen.findByRole('checkbox', { name: /T1 2 seats/i });
    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    await user.click(checkbox);
    expect(checkbox).not.toBeChecked();
    await user.click(checkbox);
    expect(checkbox).toBeChecked();

    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /back/i }));
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /review without menus/i }));
    await user.click(await screen.findByRole('button', { name: /confirm slot/i }));

    await waitFor(() => {
      expect(screen.getByText(/slot created successfully/i)).toBeInTheDocument();
    });

    expect(createStaffSlot).toHaveBeenCalledTimes(1);
    expect(createStaffSlot).toHaveBeenCalledWith(
      expect.objectContaining({ tables: [{ tableIdentifier: 'T1', seats: 2 }] })
    );

    await user.click(screen.getByRole('button', { name: /dismiss confirmation/i }));
    expect(screen.queryByText(/slot created successfully/i)).not.toBeInTheDocument();
  });

  it('should support copy tables mode from an existing slot', async () => {
    const sourceSlotsMock = {
      slots: [
        {
          id: 50,
          meal: 'dinner',
          startTime: '19:00',
          endTime: '21:00',
          tables: [{ tableId: 5, tableIdentifier: 'A1', seats: 2 }],
        },
      ],
    };
    listStaffSlots.mockResolvedValue(sourceSlotsMock);
    createStaffSlot.mockResolvedValueOnce({
      id: 100,
      date: '2026-11-15',
      meal: 'lunch',
      startTime: '12:00',
      endTime: '13:00',
      tables: [{ tableId: 5, tableIdentifier: 'A1', seats: 2 }],
    });

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('radio', { name: /copy tables from another slot/i }));

    const sourceSlotSelect = await screen.findByRole('button', { name: /existing slot/i });
    await waitFor(() => expect(sourceSlotSelect).toBeEnabled());
    await user.click(sourceSlotSelect);

    const option = await screen.findByRole('option', { name: /19:00–21:00/i });
    await user.click(option);

    expect(await screen.findByText(/tables to copy/i)).toBeInTheDocument();
    expect(screen.getAllByText('A1: 2').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /review without menus/i }));
    await user.click(await screen.findByRole('button', { name: /confirm slot/i }));

    await waitFor(() => {
      expect(createStaffSlot).toHaveBeenCalledWith(
        expect.objectContaining({ copyTablesFromSlotId: 50 })
      );
    });
  });

  it('exercises slot-date, slot-meal, slot-start, and slot-end change handlers in step 1', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await user.click(await screen.findByRole('button', { name: /meal type/i }));
    await user.click(screen.getByRole('option', { name: /dinner/i }));

    await selectTimeInPicker(user, /start time/i, /start time picker/i, '18', '30');
    await selectTimeInPicker(user, /end time/i, /end time picker/i, '20', '00');

    await user.click(screen.getByRole('button', { name: /choose service date/i }));
    const dateDialog = await screen.findByRole('dialog');
    const tomorrowBtn =
      within(dateDialog).queryByRole('button', { name: /tomorrow/i }) ||
      within(dateDialog)
        .getAllByRole('button')
        .find((btn) => /^\d+$/.test(btn.textContent?.trim() || '') && Number(btn.textContent) > 15);
    if (tomorrowBtn) {
      await user.click(tomorrowBtn);
    }

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
  });

  it('reuses an existing service time, creates a table, and removes an unused table', async () => {
    const user = userEvent.setup();
    createCatalogTable.mockResolvedValueOnce({ tableId: 9, tableIdentifier: 'Terrace', seats: 6 });
    deleteCatalogTable.mockResolvedValueOnce();

    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await user.click(await screen.findByRole('button', { name: /service time/i }));
    await user.click(screen.getByRole('option', { name: /Dinner · 19:00–21:00/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /define a new table/i }));
    await user.type(screen.getByLabelText('Table identifier'), 'Terrace');
    await user.type(screen.getByLabelText('Fixed seats'), '6');
    await user.click(screen.getByRole('button', { name: /^create table$/i }));
    expect(await screen.findByRole('checkbox', { name: /Terrace 6 seats/i })).toBeChecked();
    expect(createCatalogTable).toHaveBeenCalledWith('Terrace', 6);

    await user.click(screen.getByRole('button', { name: /remove a table/i }));
    await user.click(screen.getByRole('button', { name: /remove Terrace/i }));

    const removeModal = await screen.findByRole('dialog', { name: /remove table\?/i });
    await user.click(within(removeModal).getByRole('button', { name: /remove table/i }));

    await waitFor(() => {
      expect(deleteCatalogTable).toHaveBeenCalledWith(9);
      expect(screen.getByText(/Terrace removed from the table catalog/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /finish removing tables/i }));
  });

  it('should handle API creation errors and step-2 field errors gracefully', async () => {
    createStaffSlot.mockRejectedValueOnce(new Error('Server error during slot creation'));

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(await screen.findByRole('checkbox', { name: /T1 2 seats/i }));
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /review without menus/i }));
    await user.click(await screen.findByRole('button', { name: /confirm slot/i }));

    await waitFor(() => {
      expect(screen.getByText(/server error during slot creation/i)).toBeInTheDocument();
    });

    const tableErr = new Error('Invalid tables');
    tableErr.details = [{ field: 'tables', message: 'Invalid table configuration' }];
    createStaffSlot.mockRejectedValueOnce(tableErr);

    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /review without menus/i }));
    await user.click(await screen.findByRole('button', { name: /confirm slot/i }));
    expect(await screen.findByText('Invalid table configuration')).toBeInTheDocument();
  });

  it('handles schedule load errors and service check errors', async () => {
    listStaffSlots.mockRejectedValue(new Error('Failed to load slots'));

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    expect(await screen.findByText('Failed to load slots')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /next step/i })).toBeDisabled();
    });
    expect(screen.getByText(/select another date/i)).toBeInTheDocument();
  });

  it('handles catalog load errors in step 2', async () => {
    listStaffSlots.mockResolvedValue({ slots: [] });
    listSlotCatalog.mockRejectedValueOnce(new Error('Catalog unavailable'));

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    const nextBtn = await screen.findByRole('button', { name: /next step/i });
    await waitFor(() => expect(nextBtn).toBeEnabled());
    await user.click(nextBtn);

    expect(await screen.findByText('Catalog unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next step/i })).toBeDisabled();
  });

  it('handles submit-time schedule verification error in step 1', async () => {
    let callCount = 0;
    listStaffSlots.mockImplementation(async () => {
      callCount += 1;
      if (callCount === 3) {
        throw new Error('Schedule check timeout');
      }
      return { slots: [] };
    });

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    const nextBtn = await screen.findByRole('button', { name: /next step/i });
    await waitFor(() => expect(nextBtn).toBeEnabled());
    await user.click(nextBtn);
    expect(await screen.findByText('Schedule check timeout')).toBeInTheDocument();
    await waitFor(() => expect(nextBtn).toBeEnabled());
  });

  it('opens and cancels the confirmation modal cleanly, and handles step-3 close', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(await screen.findByRole('checkbox', { name: /T1 2 seats/i }));
    await user.click(screen.getByRole('button', { name: /next step/i }));

    const backFromStep3 = screen.queryByRole('button', { name: /back to tables/i });
    if (backFromStep3) {
      await user.click(backFromStep3);
      await user.click(screen.getByRole('button', { name: /next step/i }));
    }

    await user.click(screen.getByRole('button', { name: /review without menus/i }));
    expect(await screen.findByRole('dialog', { name: /confirm slot creation/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('validates the new-table form and shows API field error details', async () => {
    const apiFieldErr = new Error('Validation failed');
    apiFieldErr.details = [{ field: 'startTime', message: 'Overlapping slot time' }];
    createStaffSlot.mockRejectedValueOnce(apiFieldErr);

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(await screen.findByRole('checkbox', { name: /T1 2 seats/i }));

    await user.click(screen.getByRole('button', { name: /define a new table/i }));
    await user.type(screen.getByLabelText('Table identifier'), 'Terrace');
    await user.type(screen.getByLabelText('Fixed seats'), '0');
    expect(screen.getByRole('button', { name: /^create table$/i })).toBeDisabled();
    expect(await screen.findByText(/positive whole number of seats/i)).toBeInTheDocument();
    expect(screen.queryByText('Enter a table identifier.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Fixed seats')).toHaveAttribute('aria-invalid', 'true');
    expect(createCatalogTable).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /close new table form/i }));

    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /review without menus/i }));
    await user.click(await screen.findByRole('button', { name: /confirm slot/i }));

    expect(await screen.findByText('Overlapping slot time')).toBeInTheDocument();
  });

  it('supports created slot confirmation banner actions and copy source errors', async () => {
    createStaffSlot.mockResolvedValueOnce({
      id: 77,
      date: '2026-11-15',
      meal: 'lunch',
      startTime: '12:00',
      endTime: '13:00',
      tables: [{ tableId: 1, tableIdentifier: 'T1', seats: 2 }],
    });

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(await screen.findByRole('checkbox', { name: /T1 2 seats/i }));
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /review without menus/i }));
    await user.click(await screen.findByRole('button', { name: /confirm slot/i }));

    expect(await screen.findByText(/slot created successfully/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /view in schedule/i }));
    await user.click(screen.getByRole('button', { name: /create another/i }));
    expect(screen.queryByText(/slot created successfully/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /next step/i }));
    listStaffSlots.mockRejectedValueOnce(new Error('Source slots unavailable'));
    await user.click(screen.getByRole('radio', { name: /copy tables from another slot/i }));
    expect(await screen.findByText('Source slots unavailable')).toBeInTheDocument();
  });

  it('detects overlapping slots in step 1 and handles TABLE_IN_USE when removing a table', async () => {
    listStaffSlots.mockResolvedValueOnce({ slots: [] }).mockResolvedValueOnce({
      slots: [{ id: 11, startTime: '12:30', endTime: '13:30', meal: 'lunch', tables: [] }],
    });
    const inUseErr = Object.assign(new Error('Table in use'), { code: 'TABLE_IN_USE' });
    deleteCatalogTable.mockRejectedValueOnce(inUseErr);

    const user = userEvent.setup();
    render(<MemoryRouter><SlotManagementPage /></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));

    expect(await screen.findByText(/The slot overlaps another slot \(12:30–13:30\)/i)).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /next step/i })).toBeDisabled();
    listStaffSlots.mockResolvedValue({ slots: [] });
    act(() => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));

    await user.click(await screen.findByRole('button', { name: /remove a table/i }));
    await user.click(screen.getByRole('button', { name: /remove T1/i }));
    const removeModal = await screen.findByRole('dialog', { name: /remove table\?/i });
    await user.click(within(removeModal).getByRole('button', { name: /remove table/i }));

    expect(await screen.findByText('Table in use')).toBeInTheDocument();
    await user.click(within(removeModal).getByRole('button', { name: /cancel/i }));
    expect(await screen.findByText('Tables used by an existing slot cannot be removed.')).toBeInTheDocument();
    expect(screen.getByText('In use')).toBeInTheDocument();
  });
});
