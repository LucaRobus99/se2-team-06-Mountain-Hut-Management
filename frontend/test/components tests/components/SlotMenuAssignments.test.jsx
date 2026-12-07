import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SlotMenuAssignments, { SlotMenuSummary } from '../../../src/components/SlotMenuAssignments.jsx';
import * as menusApi from '../../../src/api/menus.js';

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
  StaffMenuEditor: ({ initial, onSave, onCancel }) => (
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
      <button type="button" onClick={onCancel}>
        Cancel Editor
      </button>
    </div>
  ),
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
        .mockResolvedValueOnce({
          meal: 'lunch',
          editable: true,
          menus: [{ id: 101, sourceMenuId: 1, name: 'Alpine Stew', content: '<p>**Same text**</p>', variant: false }],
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
      expect(within(fondueCard).getByRole('button', { name: '✓ Added' })).toBeDisabled();

      const assignBtn = screen.getByRole('button', { name: 'Assign 1 menu' });
      await user.click(assignBtn);

      await waitFor(() => {
        expect(menusApi.addSlotMenu).toHaveBeenCalledWith(42, { sourceMenuId: 2 });
        expect(onChanged).toHaveBeenCalled();
      });
      expect(await screen.findByText('1 menu assigned successfully.')).toBeInTheDocument();
    });

    it('keeps remaining pending selections and reports partial save count on error', async () => {
      const user = userEvent.setup();

      menusApi.listMenus.mockResolvedValue(sampleLibrary);
      menusApi.listSlotMenus.mockResolvedValue({
        meal: 'lunch',
        editable: true,
        menus: [],
      });
      menusApi.addSlotMenu
        .mockResolvedValueOnce({ id: 101 })
        .mockRejectedValueOnce(new Error('Server boom'));

      render(<SlotMenuAssignments slot={sampleSlot} />);

      await screen.findByText('Alpine Stew');
      await user.click(
        within(screen.getByText('Alpine Stew').closest('.staff-choice-card')).getByRole('button', { name: '+ Add' })
      );
      await user.click(
        within(screen.getByText('Cheese Fondue').closest('.staff-choice-card')).getByRole('button', { name: '+ Add' })
      );

      await user.click(screen.getByRole('button', { name: 'Assign 2 menus' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        /1 saved\. Server boom Remaining selections were kept\./
      );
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
          menus: [{ id: 55, sourceMenuId: 1, name: 'Alpine Stew', content: '<p>**Same text**</p>', variant: true }],
        })
        .mockResolvedValueOnce({
          meal: 'lunch',
          editable: true,
          menus: [{ id: 55, sourceMenuId: 1, name: 'Alpine Stew', content: '<p>**Same text**</p>', variant: true }],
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
      expect(await screen.findByText('Menu saved for this service.')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Remove' }));
      expect(screen.getByText('Remove menu?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(menusApi.deleteSlotMenu).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Remove' }));
      await user.click(screen.getByRole('button', { name: 'Confirm' }));

      await waitFor(() => {
        expect(menusApi.deleteSlotMenu).toHaveBeenCalledWith(42, 55);
      });
      expect(await screen.findByText('Menu removed.')).toBeInTheDocument();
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

      // Leave immediately when no pending changes exist
      await user.click(screen.getByRole('button', { name: '← Back to schedule' }));
      expect(onClose).toHaveBeenCalledTimes(1);

      // Preview a library menu
      const stewCard = screen.getByText('Alpine Stew').closest('.staff-choice-card');
      await user.click(within(stewCard).getByRole('button', { name: /View menu/i }));
      expect(screen.getByText('Preview:Alpine Stew')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close Preview' }));
      expect(screen.queryByText('Preview:Alpine Stew')).not.toBeInTheDocument();

      // Add template menu, customize it so it shows "Customized", then remove it
      await user.click(within(stewCard).getByRole('button', { name: '+ Add' }));
      await user.click(screen.getByRole('button', { name: 'Customize' }));
      await user.click(screen.getByRole('button', { name: 'Save Editor' }));
      expect(screen.getByText('Customized for this slot')).toBeInTheDocument();

      // Create a brand new custom menu via editor
      await user.click(screen.getByRole('button', { name: '+ Create menu' }));
      expect(screen.getByText('Creating:new')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save Editor' }));
      expect(screen.getByText('Custom Hut Menu')).toBeInTheDocument();

      // Remove one pending menu
      const removeButtons = screen.getAllByRole('button', { name: 'Remove' });
      await user.click(removeButtons[0]);
      expect(screen.getByText('Assign 1 menu')).toBeInTheDocument();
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
        within(screen.getByText('Alpine Stew').closest('.staff-choice-card')).getByRole('button', { name: '+ Add' })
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
      expect(await screen.findByText('Slot created and saved. You can add menus now or later.')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Review without menus →' }));
      expect(onReview).toHaveBeenCalledTimes(1);
    });
  });

  describe('SlotMenuSummary', () => {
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

      expect(await screen.findByText('MENUS · 2')).toBeInTheDocument();
      expect(screen.getByText(/Polenta/)).toBeInTheDocument();
      expect(screen.getByText(/· Customized/)).toBeInTheDocument();
      expect(screen.getByText('Salad')).toBeInTheDocument();

      const actionBtn = screen.getByRole('button', { name: 'Manage menus →' });
      expect(actionBtn).toBeEnabled();
      await user.click(actionBtn);
      expect(onOpen).toHaveBeenCalledWith(sampleSlot);
      expect(screen.queryByRole('button', { name: /Edit Polenta|Remove Salad/ })).not.toBeInTheDocument();
      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('renders read-only label when editable is false and shows error message on failure', async () => {
      menusApi.listSlotMenus.mockResolvedValueOnce({
        editable: false,
        menus: [],
      });

      const { rerender } = render(<SlotMenuSummary slot={sampleSlot} onOpen={vi.fn()} revision={1} />);
      expect(await screen.findByText('No menu yet')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'View menus · Read only' })).toBeInTheDocument();

      menusApi.listSlotMenus.mockRejectedValueOnce(new Error('Failed summary'));
      rerender(<SlotMenuSummary slot={sampleSlot} onOpen={vi.fn()} revision={2} />);
      expect(await screen.findByText('Failed summary')).toBeInTheDocument();
    });
  });
});