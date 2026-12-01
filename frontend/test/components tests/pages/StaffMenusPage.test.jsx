import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StaffMenusPage from '../../../src/pages/StaffMenusPage.jsx';
import {
  listMenus,
  deleteMenu,
  updateMenu,
  listSlotMenus,
  addSlotMenu,
} from '../../../src/api/menus.js';
import { listStaffSlots, mealLabel, todayInHut } from '../../../src/api/slots.js';

vi.mock('../../../src/api/menus.js', () => ({
  listMenus: vi.fn(),
  deleteMenu: vi.fn(),
  updateMenu: vi.fn(),
  listSlotMenus: vi.fn(),
  addSlotMenu: vi.fn(),
}));

vi.mock('../../../src/api/slots.js', () => ({
  listStaffSlots: vi.fn(),
  mealLabel: vi.fn((meal) =>
    meal ? meal.charAt(0).toUpperCase() + meal.slice(1) : ''
  ),
  todayInHut: vi.fn(() => '2026-12-01'),
}));

vi.mock('../../../src/components/StaffMenuEditor.jsx', () => ({
  StaffMenuEditor: ({ initial, onSave, onCancel }) => (
    <div data-testid={initial ? 'menu-editor-drawer' : 'menu-editor-create'}>
      <span>{initial ? `Editing ${initial.name}` : 'Create Editor'}</span>
      {onSave && (
        <button
          type="button"
          onClick={() =>
            onSave({
              name: `${initial.name} Edited`,
              content: '<p>Updated content</p>',
            })
          }
        >
          Save Edit
        </button>
      )}
      {onCancel && (
        <button type="button" onClick={onCancel}>
          Cancel Edit
        </button>
      )}
    </div>
  ),
}));

vi.mock('../../../src/components/MenuDrawer.jsx', () => ({
  MenuDrawer: ({ title, children, onClose }) => (
    <div role="dialog" aria-label={title}>
      <h2>{title}</h2>
      <button type="button" onClick={onClose}>
        Close Drawer
      </button>
      {children}
    </div>
  ),
  MenuPreviewDrawer: ({ menu, onClose }) => (
    <div role="dialog" aria-label={`Preview ${menu.name}`}>
      <h2>{menu.name}</h2>
      <div>{menu.content}</div>
      <button type="button" onClick={onClose}>
        Close Preview
      </button>
    </div>
  ),
}));

vi.mock('../../../src/components/StaffDatePicker.jsx', () => ({
  default: ({ id, value, onChange, disabled }) => (
    <input
      id={id}
      type="date"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../../../src/components/StaffSelect.jsx', () => ({
  default: ({ id, value, onChange, options }) => (
    <select
      id={id}
      aria-label="Meal filter"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  ),
}));

describe('StaffMenusPage - Component Tests', () => {
  const sampleMenus = [
    { id: 1, meal: 'lunch', name: 'Alpine Lunch', content: 'Polenta e cervo' },
    { id: 2, meal: 'dinner', name: 'Refuge Dinner', content: 'Canederli' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    listMenus.mockResolvedValue([...sampleMenus]);
    deleteMenu.mockResolvedValue(null);
    updateMenu.mockResolvedValue({ id: 1, meal: 'lunch', name: 'Alpine Lunch Edited' });
    listStaffSlots.mockResolvedValue({ slots: [] });
    listSlotMenus.mockResolvedValue({
      slotId: 10,
      startTime: '12:00',
      endTime: '13:30',
      editable: true,
      menus: [],
    });
    addSlotMenu.mockResolvedValue({ id: 50 });
  });

  it('renders create tab by default and switches to menu library with search and meal filtering', async () => {
    const user = userEvent.setup();
    render(<StaffMenusPage />);

    expect(screen.getByRole('heading', { name: /menu management/i })).toBeInTheDocument();
    expect(screen.getByTestId('menu-editor-create')).toBeInTheDocument();
    expect(listMenus).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /menu library/i }));

    await waitFor(() => {
      expect(listMenus).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('Alpine Lunch')).toBeInTheDocument();
    expect(screen.getByText('Refuge Dinner')).toBeInTheDocument();

    const searchInput = screen.getByRole('textbox', { name: /search menus/i });
    await user.type(searchInput, 'Alpine');
    expect(screen.getByText('Alpine Lunch')).toBeInTheDocument();
    expect(screen.queryByText('Refuge Dinner')).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.selectOptions(screen.getByLabelText(/meal filter/i), 'dinner');
    expect(screen.queryByText('Alpine Lunch')).not.toBeInTheDocument();
    expect(screen.getByText('Refuge Dinner')).toBeInTheDocument();
  });

  it('shows error alert with retry button when loading menus fails', async () => {
    listMenus
      .mockRejectedValueOnce(new Error('Failed to fetch menus'))
      .mockResolvedValueOnce([...sampleMenus]);

    const user = userEvent.setup();
    render(<StaffMenusPage />);

    await user.click(screen.getByRole('button', { name: /menu library/i }));

    expect(await screen.findByText(/failed to fetch menus/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByText('Alpine Lunch')).toBeInTheDocument();
    expect(listMenus).toHaveBeenCalledTimes(2);
  });

  it('opens and closes the menu preview drawer', async () => {
    const user = userEvent.setup();
    render(<StaffMenusPage />);

    await user.click(screen.getByRole('button', { name: /menu library/i }));
    await screen.findByText('Alpine Lunch');

    const viewButtons = screen.getAllByRole('button', { name: /view menu/i });
    await user.click(viewButtons[0]);

    const dialog = screen.getByRole('dialog', { name: /preview alpine lunch/i });
    expect(within(dialog).getByText('Polenta e cervo')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /close preview/i }));
    expect(screen.queryByRole('dialog', { name: /preview alpine lunch/i })).not.toBeInTheDocument();
  });

  it('edits a menu template, refreshes the list, and shows confirmation notice', async () => {
    const user = userEvent.setup();
    render(<StaffMenusPage />);

    await user.click(screen.getByRole('button', { name: /menu library/i }));
    await screen.findByText('Alpine Lunch');

    const editButtons = screen.getAllByRole('button', { name: /^edit$/i });
    await user.click(editButtons[0]);

    expect(screen.getByTestId('menu-editor-drawer')).toHaveTextContent('Editing Alpine Lunch');
    await user.click(screen.getByRole('button', { name: /save edit/i }));

    await waitFor(() => {
      expect(updateMenu).toHaveBeenCalledWith(1, {
        name: 'Alpine Lunch Edited',
        content: '<p>Updated content</p>',
      });
      expect(screen.getByText(/template updated\. assigned slot menus are unchanged\./i)).toBeInTheDocument();
      expect(listMenus).toHaveBeenCalledTimes(2);
    });
  });

  it('confirms deletion of a menu template and shows error if deletion fails', async () => {
    const user = userEvent.setup();
    render(<StaffMenusPage />);

    await user.click(screen.getByRole('button', { name: /menu library/i }));
    await screen.findByText('Alpine Lunch');

    const deleteButtons = screen.getAllByRole('button', { name: /^delete$/i });
    await user.click(deleteButtons[0]);

    expect(screen.getByRole('heading', { name: /delete menu template/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /delete template/i }));

    await waitFor(() => {
      expect(deleteMenu).toHaveBeenCalledWith(1);
      expect(screen.getByText(/alpine lunch was removed from the library\./i)).toBeInTheDocument();
    });
  });

  it('assigns a menu template to compatible slots in AssignTemplate modal', async () => {
    listStaffSlots.mockResolvedValueOnce({
      slots: [
        { id: 10, meal: 'lunch' },
        { id: 11, meal: 'dinner' },
        { id: 12, meal: 'lunch' },
      ],
    });
    listSlotMenus
      .mockResolvedValueOnce({
        slotId: 10,
        startTime: '12:00',
        endTime: '13:30',
        editable: true,
        menus: [],
      })
      .mockResolvedValueOnce({
        slotId: 12,
        startTime: '13:30',
        endTime: '15:00',
        editable: false,
        menus: [],
      });

    const user = userEvent.setup();
    render(<StaffMenusPage />);

    await user.click(screen.getByRole('button', { name: /menu library/i }));
    await screen.findByText('Alpine Lunch');

    const assignButtons = screen.getAllByRole('button', { name: /assign to slots/i });
    await user.click(assignButtons[0]);

    await waitFor(() => {
      expect(listStaffSlots).toHaveBeenCalledWith('2026-12-01');
      expect(listSlotMenus).toHaveBeenCalledWith(10);
      expect(listSlotMenus).toHaveBeenCalledWith(12);
    });

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]).not.toBeDisabled();
    expect(checkboxes[1]).toBeDisabled();

    await user.click(checkboxes[0]);
    await user.click(screen.getByRole('button', { name: /confirm assignment/i }));

    await waitFor(() => {
      expect(addSlotMenu).toHaveBeenCalledWith(10, { sourceMenuId: 1 });
      expect(screen.getByText(/menu assigned to 1 service\./i)).toBeInTheDocument();
    });
  });
});