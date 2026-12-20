import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SlotManagementPage from '../../src/pages/SlotManagementPage.jsx';
import { addSlotMenu, listMenus } from '../../src/api/menus.js';
import { createStaffSlot, listStaffSlots, listSlotCatalog, deleteCatalogTable } from '../../src/api/slots.js';

vi.mock('../../src/api/menus.js', () => ({
  listMenus: vi.fn(async () => []),
  addSlotMenu: vi.fn(),
  listSlotMenus: vi.fn(async () => ({ menus: [], editable: true })),
}));

vi.mock('../../src/api/slots.js', async (importOriginal) => ({
  ...(await importOriginal()),
  todayInHut: vi.fn(() => '2026-11-15'),
  createStaffSlot: vi.fn(),
  listStaffSlots: vi.fn(),
  listSlotCatalog: vi.fn(),
  deleteCatalogTable: vi.fn(),
}));

const createdSlot = {
  id: 1, date: '2026-11-15', meal: 'lunch', startTime: '12:00', endTime: '13:00',
  status: 'available', tables: [{ tableId: 1, tableIdentifier: 'T1', seats: 4 }, { tableId: 2, tableIdentifier: 'T2', seats: 4 }],
};

async function openConfirmation(user) {
  render(<SlotManagementPage />);
  await user.click(screen.getByRole('button', { name: /create a new slot/i }));
  await screen.findByText('No slots for this date');
  await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
  for (const checkbox of await screen.findAllByRole('checkbox')) await user.click(checkbox);
  await user.click(screen.getByRole('button', { name: /next step/i }));
  await user.click(screen.getByRole('button', { name: /review without menus/i }));
  return screen.findByRole('dialog');
}

describe('SlotManagementPage confirmation popup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createStaffSlot.mockReset();
    addSlotMenu.mockReset();
    listMenus.mockReset().mockResolvedValue([]);
    Element.prototype.scrollIntoView = vi.fn();
    listStaffSlots.mockResolvedValue({ slots: [] });
    listSlotCatalog.mockResolvedValue({ tables: createdSlot.tables, timePatterns: [] });
  });

  it('blocks overlapping service times before entering table configuration', async () => {
    listStaffSlots.mockResolvedValue({slots:[createdSlot]});
    const user = userEvent.setup();
    render(<SlotManagementPage/>);
    await user.click(screen.getByRole('button',{name:/create a new slot/i}));
    expect(await screen.findByText(/overlaps another slot/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next step/i })).toBeDisabled();
    expect(screen.queryByRole('heading',{name:'Table configuration'})).not.toBeInTheDocument();
    expect(createStaffSlot).not.toHaveBeenCalled();
  });

  it('does not offer removal for a table already in use', async () => {
    listSlotCatalog.mockResolvedValue({tables:[{...createdSlot.tables[0],removable:false}, {...createdSlot.tables[1],removable:true}], timePatterns:[]});
    const user=userEvent.setup();
    render(<SlotManagementPage/>);
    await user.click(screen.getByRole('button',{name:/create a new slot/i}));
    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(await screen.findByRole('button',{name:/remove a table/i}));
    expect(screen.getByText(/Tables used by an existing slot cannot be removed/i)).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Remove T1'})).not.toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Remove T2'})).toBeEnabled();
  });

  it('shows a summary of the slot without calling the API', async () => {
    const dialog = await openConfirmation(userEvent.setup());

    expect(within(dialog).getByText('Lunch')).toBeInTheDocument();
    expect(within(dialog).getByText('12:00–13:00')).toBeInTheDocument();
    expect(within(dialog).getByText('2 tables · 8 seats')).toBeInTheDocument();
    expect(within(dialog).getByText('T1: 4')).toBeInTheDocument();
    expect(within(dialog).getByText('T2: 4')).toBeInTheDocument();
    expect(createStaffSlot).not.toHaveBeenCalled();
  });

  it('removes a catalog table only after confirmation and updates the selection', async () => {
    const user = userEvent.setup();
    deleteCatalogTable.mockResolvedValueOnce(null);
    render(<SlotManagementPage />);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    const checkbox = await screen.findByRole('checkbox', { name: 'T1 4 seats' });
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: /remove a table/i }));
    await user.click(screen.getByRole('button', { name: 'Remove T1' }));
    const dialog = await screen.findByRole('dialog');
    expect(deleteCatalogTable).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Remove table' }));
    expect(await screen.findByText('T1 removed from the table catalog.')).toBeInTheDocument();
    expect(deleteCatalogTable).toHaveBeenCalledWith(1);
    expect(screen.queryByRole('checkbox', { name: 'T1 4 seats' })).not.toBeInTheDocument();
  });

  it('preserves the table when the server rejects removal', async () => {
    const user = userEvent.setup();
    deleteCatalogTable.mockRejectedValueOnce(new Error('This table is used by an existing slot or reservation and cannot be removed.'));
    render(<SlotManagementPage />);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await screen.findByRole('checkbox', { name: 'T1 4 seats' });
    await user.click(screen.getByRole('button', { name: /remove a table/i }));
    await user.click(screen.getByRole('button', { name: 'Remove T1' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove table' }));
    expect(await within(dialog).findByText(/this table is used/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /finish removing tables/i }));
    expect(screen.getByRole('checkbox', { name: 'T1 4 seats' })).toBeInTheDocument();
  });

  it('does not silently select any tables', async () => {
    const user = userEvent.setup();
    render(<SlotManagementPage />);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));
    await screen.findByText('No slots for this date');

    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    for (const checkbox of await screen.findAllByRole('checkbox')) expect(checkbox).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(screen.getByRole('button', { name: /review without menus/i }));

    expect(within(await screen.findByRole('dialog')).getByText('0 tables · 0 seats')).toBeInTheDocument();
    expect(createStaffSlot).not.toHaveBeenCalled();
  });

  it('never calls the API when cancelled', async () => {
    const user = userEvent.setup();
    const dialog = await openConfirmation(user);

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createStaffSlot).not.toHaveBeenCalled();
  });

  it('creates the slot only once confirmed', async () => {
    const user = userEvent.setup();
    createStaffSlot.mockResolvedValue(createdSlot);
    const dialog = await openConfirmation(user);

    await user.click(within(dialog).getByRole('button', { name: 'Confirm and create slot' }));

    await waitFor(() => expect(createStaffSlot).toHaveBeenCalledTimes(1));
    expect(createStaffSlot).toHaveBeenCalledWith(expect.objectContaining({
      startTime: '12:00', endTime: '13:00', meal: 'lunch',
      tables: [{ tableIdentifier: 'T1', seats: 4 }, { tableIdentifier: 'T2', seats: 4 }],
    }));
    expect(await screen.findByText('Slot created successfully')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps menu selections through Back and Cancel and assigns them only after slot confirmation', async () => {
    const user = userEvent.setup();
    const lunch = { id: 20, meal: 'lunch', name: 'Mountain lunch', content: '<p>Polenta</p>' };
    listMenus.mockResolvedValue([lunch, { id: 21, meal: 'dinner', name: 'Hut dinner', content: '<p>Soup</p>' }, { id: 22, meal: 'lunch', name: 'Trail lunch', content: '<p>Sandwich</p>' }]);
    createStaffSlot.mockResolvedValue({ ...createdSlot, tables: [createdSlot.tables[0]] });
    addSlotMenu.mockResolvedValue({ id: 30, sourceMenuId: 20, name: lunch.name, content: lunch.content });
    render(<SlotManagementPage />);
    await user.click(screen.getByRole('button', { name: /create a new slot/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /next step/i })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /next step/i }));
    await user.click(await screen.findByRole('checkbox', { name: 'T1 4 seats' }));
    await user.click(screen.getByRole('button', { name: /next step/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Mountain lunch')).toBeInTheDocument();
    expect(screen.queryByText('Hut dinner')).not.toBeInTheDocument();
    await user.click(within(screen.getByText('Mountain lunch').closest('.staff-choice-card')).getByRole('button', { name: /^\+ Add$/i }));
    expect(screen.getByText('Mountain lunch').closest('.staff-assignment-selected')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^\+ Add$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Create menu' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Browse available menus' }));
    expect(screen.getByText('Trail lunch')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^\+ Add$/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.getByRole('checkbox', { name: 'T1 4 seats' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /next step/i }));
    expect((await screen.findByText('Mountain lunch')).closest('.staff-assignment-selected')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /review slot/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Mountain lunch')).toBeInTheDocument();
    expect(createStaffSlot).not.toHaveBeenCalled();
    expect(addSlotMenu).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(createStaffSlot).not.toHaveBeenCalled();
    expect(addSlotMenu).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /review slot/i }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirm and create slot' }));
    await screen.findByText('Slot created successfully');
    expect(createStaffSlot).toHaveBeenCalledTimes(1);
    expect(addSlotMenu).toHaveBeenCalledTimes(1);
    expect(addSlotMenu).toHaveBeenCalledWith(createdSlot.id, { sourceMenuId: 20 });
  });

  it('closes the popup and shows the error when creation fails', async () => {
    const user = userEvent.setup();
    createStaffSlot.mockRejectedValue(new Error('The slot overlaps an existing one.'));
    const dialog = await openConfirmation(user);

    await user.click(within(dialog).getByRole('button', { name: 'Confirm and create slot' }));

    expect(await screen.findByText('The slot overlaps an existing one.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
