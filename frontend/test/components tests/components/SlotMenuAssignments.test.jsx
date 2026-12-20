import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SlotMenuAssignments, { SlotMenuSummary } from '../../../src/components/SlotMenuAssignments.jsx';
import * as menusApi from '../../../src/api/menus.js';

let latestValidateInput = null;

vi.mock('../../../src/api/menus.js', () => ({
  listMenus: vi.fn(),
  listSlotMenus: vi.fn(),
  addSlotMenu: vi.fn(),
  updateSlotMenu: vi.fn(),
  deleteSlotMenu: vi.fn(),
}));

vi.mock('../../../src/api/slots.js', () => ({
  mealLabel: (meal) => (meal === 'lunch' ? 'Lunch' : meal === 'dinner' ? 'Dinner' : String(meal)),
}));

vi.mock('../../../src/components/StaffMenuEditor.jsx', () => ({
  StaffMenuEditor: ({ initial, validateInput, onSave, onCancel }) => {
    latestValidateInput = validateInput;
    return (
      <div data-testid="mock-editor">
        <span>{initial ? `Editing:${initial.name}` : 'Creating:new'}</span>
        <button
          type="button"
          onClick={() =>
            onSave({
              name: initial ? `${initial.name} Edited` : 'Custom Hut Menu',
              content: initial ? initial.content : '<p>Polenta</p>',
            })
          }
        >
          Save Editor
        </button>
        <button
          type="button"
          onClick={() =>
            onSave({
              name: initial ? initial.name : 'Equivalent Menu',
              content: '<p>**Same text**</p>',
            })
          }
        >
          Save Equivalent Content
        </button>
        <button type="button" onClick={() => onCancel()}>
          Cancel Editor
        </button>
      </div>
    );
  },
}));

vi.mock('../../../src/components/MenuDrawer.jsx', () => ({
  MenuDrawer: ({ title, children, onClose }) => (
    <div role="dialog" aria-label={title}>
      <span>{title}</span>
      <button type="button" onClick={onClose}>
        Close Drawer
      </button>
      {children}
    </div>
  ),
  MenuPreviewContent: ({ menu }) => <span>Preview:{menu.name}</span>,
  MenuPreviewDrawer: ({ menu, onClose }) => (
    <div data-testid="menu-preview-drawer">
      <span>Preview:{menu.name}</span>
      <button type="button" onClick={onClose}>
        Close Preview
      </button>
    </div>
  ),
}));

const sampleSlot = {
  id: 42,
  date: '2026-12-10',
  meal: 'lunch',
  startTime: '12:00',
  endTime: '14:00',
};

const sampleLibrary = [
  { id: 1, meal: 'lunch', name: 'Alpine Stew', content: '<p>**Same text**</p>' },
  { id: 2, meal: 'lunch', name: 'Cheese Fondue', content: '<p>Fondue</p>' },
  { id: 3, meal: 'dinner', name: 'Evening Roast', content: '<p>Roast</p>' },
];

describe('SlotMenuAssignments & SlotMenuSummary - Component Tests', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    latestValidateInput = null;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  describe('SlotMenuAssignments', () => {
    it('opens a management drawer, returns from preview and edit, toggles browse, and closes without changing the slot', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({
        meal: 'lunch',
        editable: true,
        menus: [{ id: 55, sourceMenuId: 1, name: 'Alpine Stew', content: '<p>Stew</p>' }],
      });
      render(<SlotMenuAssignments slot={sampleSlot} managementDrawer onClose={onClose} />);
      expect(await screen.findByText('Alpine Stew')).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Manage slot menu' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '← Back to schedule' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Search compatible menus')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'View menu' }));
      expect(screen.getByRole('dialog', { name: 'Menu preview' })).toBeInTheDocument();
      expect(screen.getByText('Preview:Alpine Stew')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '← Back to slot menu' }));
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      expect(screen.getByRole('dialog', { name: 'Customize menu' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close Drawer' }));
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('dialog', { name: 'Manage slot menu' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Browse available menus' }));
      expect(screen.getByLabelText('Search compatible menus')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '+ Add' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close Drawer' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(menusApi.updateSlotMenu).not.toHaveBeenCalled();
      expect(menusApi.deleteSlotMenu).not.toHaveBeenCalled();
    });

    it('keeps the available menu accordion usable with no selection and restores it after removal', async () => {
      const user = userEvent.setup();
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({ meal: 'lunch', editable: true, menus: [] });
      render(<SlotMenuAssignments slot={sampleSlot} managementDrawer onClose={vi.fn()} />);
      await screen.findByText('Alpine Stew');
      expect(screen.getAllByRole('heading', { name: 'Menu for this service' })).toHaveLength(1);
      expect(screen.queryByText('Menu for this slot')).not.toBeInTheDocument();
      const availableCard = screen.getByText('Alpine Stew').closest('.staff-choice-card');
      expect(within(availableCard).getAllByRole('button').map(button => button.textContent.trim())).toEqual(['+ Add', 'View menu']);
      const expanded = screen.getByRole('button', { name: 'Hide available menus' });
      expect(expanded).toHaveAttribute('aria-expanded', 'true');
      await user.click(expanded);
      expect(screen.queryByLabelText('Search compatible menus')).not.toBeInTheDocument();
      const collapsed = screen.getByRole('button', { name: 'Browse available menus' });
      expect(collapsed).toHaveAttribute('aria-expanded', 'false');
      await user.click(collapsed);
      await user.type(screen.getByLabelText('Search compatible menus'), 'Alpine');
      expect(screen.queryByText('Cheese Fondue')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'View menu: Alpine Stew' }));
      expect(screen.getByText('Preview:Alpine Stew')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '← Back to slot menu' }));
      expect(screen.getByLabelText('Search compatible menus')).toHaveValue('Alpine');
      await user.click(screen.getByRole('button', { name: '+ Add' }));
      expect(screen.getByRole('button', { name: 'Browse available menus' })).toHaveAttribute('aria-expanded', 'false');
      expect(within(screen.getByText('Alpine Stew').closest('.staff-menu-stacked')).getAllByRole('button').map(button => button.textContent.trim())).toEqual(['Customize', 'Remove', 'View menu']);
      await user.click(screen.getByRole('button', { name: 'Remove' }));
      expect(screen.getByLabelText('Search compatible menus')).toHaveValue('');
      expect(screen.getByText('Cheese Fondue')).toBeInTheDocument();
    });

    it('rejects duplicate menu names assigned to the same slot in validateEditor', async () => {
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({
        meal: 'lunch',
        editable: true,
        menus: [
          { id: 55, sourceMenuId: 1, name: 'Alpine Stew', content: '<p>Stew</p>' },
          { id: 56, sourceMenuId: 2, name: 'Cheese Fondue', content: '<p>Fondue</p>' },
        ],
      });

      render(<SlotMenuAssignments slot={sampleSlot} />);
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(2));

      const [firstEditBtn] = screen.getAllByRole('button', { name: 'Edit' });
      fireEvent.click(firstEditBtn);
      expect(screen.getByTestId('mock-editor')).toBeInTheDocument();

      expect(typeof latestValidateInput).toBe('function');
      expect(() =>
        latestValidateInput({ name: 'Cheese Fondue', content: '<p>Duplicate name</p>' })
      ).toThrow(/already assigned to this slot/i);
    });

    it('rejects duplicate reusable template names when saveAsTemplate is true', async () => {
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({
        meal: 'lunch',
        editable: true,
        menus: [{ id: 56, sourceMenuId: 2, name: 'Cheese Fondue', content: '<p>Fondue</p>' }],
      });

      render(<SlotMenuAssignments slot={sampleSlot} />);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
      expect(screen.getByTestId('mock-editor')).toBeInTheDocument();

      expect(typeof latestValidateInput).toBe('function');
      expect(() =>
        latestValidateInput({
          name: 'Alpine Stew',
          content: '<p>Template name</p>',
          saveAsTemplate: true,
        })
      ).toThrow(/reusable menu with this name already exists/i);
    });

    it('confirms discarding an unassigned selection when closing the management drawer', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({ meal: 'lunch', editable: true, menus: [] });
      render(<SlotMenuAssignments slot={sampleSlot} managementDrawer onClose={onClose} />);
      const card = (await screen.findByText('Alpine Stew')).closest('.staff-choice-card');
      await user.click(within(card).getByRole('button', { name: '+ Add' }));
      expect(screen.getByRole('heading', { name: 'Menu for this service' })).toBeInTheDocument();
      expect(screen.getByText('Not assigned yet. Confirm the assignment to save it.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close Drawer' }));
      expect(screen.getByText('Discard unsaved menus?')).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Confirm' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(menusApi.addSlotMenu).not.toHaveBeenCalled();
    });

    it('loads slot menus and filters library by slot meal, supporting search, pick, and savePending', async () => {
      const user = userEvent.setup();
      const onChanged = vi.fn();

      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus
        .mockResolvedValueOnce({
          meal: 'lunch',
          editable: true,
          menus: [],
        })
        .mockResolvedValueOnce({ meal: 'lunch', editable: true, menus: [] })
        .mockResolvedValueOnce({
          meal: 'lunch',
          editable: true,
          menus: [
            {
              id: 101,
              sourceMenuId: 2,
              name: 'Cheese Fondue',
              content: '<p>Fondue</p>',
              variant: false,
            },
          ],
        });
      menusApi.addSlotMenu.mockResolvedValueOnce({ id: 101 });

      render(<SlotMenuAssignments slot={sampleSlot} onChanged={onChanged} />);

      expect(screen.getByRole('status')).toHaveTextContent('Loading menus…');

      expect(await screen.findByText('Alpine Stew')).toBeInTheDocument();
      expect(screen.getByText('Cheese Fondue')).toBeInTheDocument();
      expect(screen.queryByText('Evening Roast')).not.toBeInTheDocument();
      expect(screen.getByText('10/12/2026 · Lunch · 12:00–14:00')).toBeInTheDocument();

      const searchInput = screen.getByLabelText('Search compatible menus');
      await user.type(searchInput, 'Fondue');
      expect(screen.queryByText('Alpine Stew')).not.toBeInTheDocument();
      expect(screen.getByText('Cheese Fondue')).toBeInTheDocument();
      await user.clear(searchInput);

      const fondueCard = screen.getByText('Cheese Fondue').closest('.staff-choice-card');
      await user.click(within(fondueCard).getByRole('button', { name: '+ Add' }));
      expect(screen.getByText('Cheese Fondue').closest('.staff-assignment-selected')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '+ Add' })).not.toBeInTheDocument();

      const assignBtn = screen.getByRole('button', { name: 'Assign 1 menu' });
      await user.click(assignBtn);

      await waitFor(() => {
        expect(menusApi.addSlotMenu).toHaveBeenCalledWith(42, { sourceMenuId: 2 });
        expect(onChanged).toHaveBeenCalled();
      });
      expect(screen.getByText('Cheese Fondue').closest('.staff-assignment-selected')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Assign 1 menu' })).not.toBeInTheDocument();
      expect(screen.queryByText('1 menu assigned successfully.')).not.toBeInTheDocument();
    });

    it('handles refresh error when listSlotMenus fails after a mutation error', async () => {
      const user = userEvent.setup();
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus
        .mockResolvedValueOnce({ meal: 'lunch', editable: true, menus: [] })
        .mockRejectedValueOnce(new Error('Refresh failed'));
      menusApi.addSlotMenu.mockRejectedValueOnce(new Error('Save failed'));

      render(<SlotMenuAssignments slot={sampleSlot} />);
      await screen.findByText('Alpine Stew');
      await user.click(
        within(screen.getByText('Alpine Stew').closest('.staff-choice-card')).getByRole('button', {
          name: '+ Add',
        })
      );
      await user.click(screen.getByRole('button', { name: 'Assign 1 menu' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(/Refresh failed/i);
    });

    it('allows only one pending menu and retains the selection if saving fails', async () => {
      const user = userEvent.setup();
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({ meal: 'lunch', editable: true, menus: [] });
      menusApi.addSlotMenu.mockRejectedValueOnce(new Error('Server boom'));
      render(<SlotMenuAssignments slot={sampleSlot} />);
      await screen.findByText('Alpine Stew');
      await user.click(
        within(screen.getByText('Alpine Stew').closest('.staff-choice-card')).getByRole('button', {
          name: '+ Add',
        })
      );
      await user.click(screen.getByRole('button', { name: 'Browse available menus' }));
      expect(screen.getByText('Cheese Fondue')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '+ Add' })).not.toBeInTheDocument();
      expect(screen.getAllByText('Alpine Stew')).toHaveLength(1);
      await user.click(screen.getByRole('button', { name: 'Hide available menus' }));
      expect(screen.queryByRole('button', { name: '+ Create menu' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Assign 1 menu' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Server boom');
      await waitFor(() => expect(screen.getByRole('button', { name: 'Assign 1 menu' })).toBeEnabled());
      expect(menusApi.addSlotMenu).toHaveBeenCalledTimes(1);
    });

    it('rechecks the slot before adding and refuses a newly occupied service', async () => {
      const user = userEvent.setup();
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      const occupied = {
        meal: 'lunch',
        editable: true,
        menus: [{ id: 99, name: 'Existing menu', content: '<p>Soup</p>' }],
      };
      menusApi.listSlotMenus
        .mockResolvedValueOnce({ meal: 'lunch', editable: true, menus: [] })
        .mockResolvedValue(occupied);
      render(<SlotMenuAssignments slot={sampleSlot} />);
      await screen.findByText('Alpine Stew');
      await user.click(
        within(screen.getByText('Alpine Stew').closest('.staff-choice-card')).getByRole('button', {
          name: '+ Add',
        })
      );
      await user.click(screen.getByRole('button', { name: 'Assign 1 menu' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/no longer available/i);
      expect(menusApi.addSlotMenu).not.toHaveBeenCalled();
      expect(await screen.findByText('Existing menu')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '+ Create menu' })).not.toBeInTheDocument();
    });

    it('keeps legacy multi-menu services visible and blocks additional assignments', async () => {
      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({
        meal: 'lunch',
        editable: true,
        menus: [
          { id: 51, name: 'Legacy one', content: '<p>Soup</p>' },
          { id: 52, name: 'Legacy two', content: '<p>Stew</p>' },
        ],
      });
      render(<SlotMenuAssignments slot={sampleSlot} />);
      expect(await screen.findByText('Legacy one')).toBeInTheDocument();
      expect(screen.getByText('Legacy two')).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(/multiple previously assigned menus/i);
      expect(screen.queryByRole('button', { name: '+ Add' })).not.toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(2);
      expect(menusApi.deleteSlotMenu).not.toHaveBeenCalled();
    });

    it('opens editor for existing slot menu, preserves canonical equivalent content, saves update, and supports deleting', async () => {
      const user = userEvent.setup();
      const onChanged = vi.fn();
      const onEditingChange = vi.fn();

      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus
        .mockResolvedValueOnce({
          meal: 'lunch',
          editable: true,
          menus: [
            {
              id: 55,
              sourceMenuId: 1,
              name: 'Alpine Stew',
              content: '<p>**Same text**</p>',
              variant: true,
            },
          ],
        })
        .mockResolvedValueOnce({
          meal: 'lunch',
          editable: true,
          menus: [
            {
              id: 55,
              sourceMenuId: 1,
              name: 'Alpine Stew',
              content: '<p>**Same text**</p>',
              variant: true,
            },
          ],
        })
        .mockResolvedValueOnce({
          meal: 'lunch',
          editable: true,
          menus: [],
        });
      menusApi.updateSlotMenu.mockResolvedValueOnce({ id: 55 });
      menusApi.deleteSlotMenu.mockResolvedValueOnce(undefined);

      render(
        <SlotMenuAssignments
          slot={sampleSlot}
          onChanged={onChanged}
          onEditingChange={onEditingChange}
        />
      );

      expect(await screen.findByText('Customized for this slot')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Edit' }));
      expect(screen.getByText('Editing:Alpine Stew')).toBeInTheDocument();
      expect(onEditingChange).toHaveBeenCalledWith(true);

      await user.click(screen.getByRole('button', { name: 'Save Equivalent Content' }));

      await waitFor(() => {
        expect(menusApi.updateSlotMenu).toHaveBeenCalledWith(42, 55, {
          name: 'Alpine Stew',
          content: '<p>**Same text**</p>',
        });
      });
      expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument();
      expect(screen.queryByText('Menu saved for this service.')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Remove' }));
      expect(screen.getByText('Remove menu?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(menusApi.deleteSlotMenu).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Remove' }));
      await user.click(screen.getByRole('button', { name: 'Confirm' }));

      await waitFor(() => {
        expect(menusApi.deleteSlotMenu).toHaveBeenCalledWith(42, 55);
      });
      expect(await screen.findByText(/No menu selected|No menu was assigned/)).toBeInTheDocument();
      expect(screen.queryByText('Menu removed.')).not.toBeInTheDocument();
    });

    it('supports creating, previewing, customizing, and removing pending menus, plus leaving directly when clean', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();

      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({
        meal: 'lunch',
        editable: true,
        menus: [],
      });

      render(<SlotMenuAssignments slot={sampleSlot} onClose={onClose} />);
      await screen.findByText('Alpine Stew');

      await user.click(screen.getByRole('button', { name: '← Back to schedule' }));
      expect(onClose).toHaveBeenCalledTimes(1);

      const stewCard = screen.getByText('Alpine Stew').closest('.staff-choice-card');
      await user.click(within(stewCard).getByRole('button', { name: /View menu/i }));
      expect(screen.getByText('Preview:Alpine Stew')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close Preview' }));
      expect(screen.queryByText('Preview:Alpine Stew')).not.toBeInTheDocument();

      await user.click(within(stewCard).getByRole('button', { name: '+ Add' }));
      await user.click(screen.getByRole('button', { name: 'Customize' }));
      await user.click(screen.getByRole('button', { name: 'Save Editor' }));
      expect(screen.getByText('Customized for this slot')).toBeInTheDocument();

      expect(screen.queryByRole('button', { name: '+ Create menu' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Remove' }));
      await user.click(screen.getByRole('button', { name: '+ Create menu' }));
      expect(screen.getByText('Creating:new')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save Editor' }));
      expect(screen.getByText('Custom Hut Menu')).toBeInTheDocument();

      expect(screen.getByRole('button', { name: 'Assign 1 menu' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Remove' }));
      expect(screen.queryByRole('button', { name: 'Assign 1 menu' })).not.toBeInTheDocument();
    });

    it('handles initial load error and retries loading cleanly', async () => {
      const user = userEvent.setup();

      menusApi.listMenus
        .mockRejectedValueOnce(new Error('Network down'))
        .mockResolvedValueOnce(sampleLibrary);
      menusApi.listSlotMenus
        .mockRejectedValueOnce(new Error('Network down'))
        .mockResolvedValueOnce({
          meal: 'lunch',
          editable: true,
          menus: [],
        });

      render(<SlotMenuAssignments slot={sampleSlot} />);

      expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
      await user.click(screen.getByRole('button', { name: 'Retry loading' }));

      expect(await screen.findByText('Alpine Stew')).toBeInTheDocument();
    });

    it('prompts before leaving when there are unsaved pending menus, and renders read-only view when not editable', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();

      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValueOnce({
        meal: 'lunch',
        editable: true,
        menus: [],
      });

      const { unmount } = render(<SlotMenuAssignments slot={sampleSlot} onClose={onClose} />);
      await screen.findByText('Alpine Stew');

      await user.click(
        within(screen.getByText('Alpine Stew').closest('.staff-choice-card')).getByRole('button', {
          name: '+ Add',
        })
      );
      await user.click(screen.getByRole('button', { name: '← Back to schedule' }));

      expect(screen.getByText('Discard unsaved menus?')).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: 'Confirm' }));
      expect(onClose).toHaveBeenCalledTimes(1);

      unmount();

      menusApi.listMenus.mockResolvedValueOnce(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValueOnce({
        meal: 'lunch',
        editable: false,
        menus: [{ id: 77, name: 'Past Menu', content: '<p>Past</p>' }],
      });

      render(<SlotMenuAssignments slot={sampleSlot} onClose={onClose} />);
      expect(await screen.findByText(/This service has already started\./)).toBeInTheDocument();
      expect(screen.queryByLabelText('Search compatible menus')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    });

    it('supports draft wizard mode without calling listSlotMenus and triggers onReview', async () => {
      const user = userEvent.setup();
      const onReview = vi.fn();
      const onDraftChange = vi.fn();

      menusApi.listMenus.mockResolvedValueOnce(sampleLibrary);

      render(
        <SlotMenuAssignments
          slot={sampleSlot}
          draft
          created
          pendingDraft={[]}
          onDraftChange={onDraftChange}
          onReview={onReview}
          onClose={vi.fn()}
        />
      );

      expect(menusApi.listSlotMenus).not.toHaveBeenCalled();
      expect(
        await screen.findByText('Slot created and saved. You can add one menu now or later.')
      ).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Review without menus →' }));
      expect(onReview).toHaveBeenCalledTimes(1);
    });
  });

  describe('SlotMenuSummary', () => {
    it('groups the menu label and name beside the decorative book icon', async () => {
      menusApi.listSlotMenus.mockResolvedValueOnce({
        editable: true,
        menus: [{ id: 1, name: 'Continental' }],
      });
      render(<SlotMenuSummary slot={sampleSlot} />);
      const menu = await screen.findByText('Continental');
      expect(menu).toHaveClass('staff-slot-menu-tile');
      const content = screen.getByText('Menu').closest('.staff-slot-menu-content');
      expect(content).toContainElement(menu);
      expect(content.querySelector('.staff-slot-menu-icon')).toHaveAttribute('aria-hidden', 'true');
      expect(screen.queryByText('Menus · 1')).not.toBeInTheDocument();
    });

    it('renders loading, menu list with modified badge, and action button states', async () => {
      const user = userEvent.setup();
      const onOpen = vi.fn();

      menusApi.listSlotMenus.mockResolvedValueOnce({
        editable: true,
        menus: [
          { id: 1, name: 'Polenta', variant: true },
          { id: 2, name: 'Salad', variant: false },
        ],
      });

      render(<SlotMenuSummary slot={sampleSlot} onOpen={onOpen} revision={1} />);

      expect(screen.getByText('Loading menus…')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '+ Add menus' })).toBeDisabled();

      expect(await screen.findByText('Menus · 2')).toBeInTheDocument();
      expect(screen.getByText(/Polenta/)).toBeInTheDocument();
      expect(screen.getByText(/· Customized/)).toBeInTheDocument();
      expect(screen.getByText('Salad')).toBeInTheDocument();

      const actionBtn = screen.getByRole('button', { name: 'Manage menus →' });
      expect(actionBtn).toBeEnabled();
      await user.click(actionBtn);
      expect(onOpen).toHaveBeenCalledWith(sampleSlot);
      expect(
        screen.queryByRole('button', { name: /Edit Polenta|Remove Salad/ })
      ).not.toBeInTheDocument();
      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('renders read-only label when editable is false and shows error message with retry on failure', async () => {
      const user = userEvent.setup();
      menusApi.listSlotMenus
        .mockResolvedValueOnce({
          editable: false,
          menus: [],
        })
        .mockRejectedValueOnce(new Error('Failed summary'))
        .mockResolvedValueOnce({
          editable: true,
          menus: [],
        });

      const { rerender } = render(
        <SlotMenuSummary slot={sampleSlot} onOpen={vi.fn()} revision={1} />
      );
      expect(await screen.findByText('No menu yet')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'View menus · Read only' })).toBeInTheDocument();

      rerender(<SlotMenuSummary slot={sampleSlot} onOpen={vi.fn()} revision={2} />);
      expect(await screen.findByText('Failed summary')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Retry menus' }));
      expect(await screen.findByText('No menu yet')).toBeInTheDocument();
    });
  });
});
