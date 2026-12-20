import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StaffMenuEditor } from '../../../src/components/StaffMenuEditor.jsx';
import * as menusApi from '../../../src/api/menus.js';

vi.mock('../../../src/api/menus.js', () => ({
  listMenus: vi.fn(),
  createMenu: vi.fn(),
  updateMenu: vi.fn(),
}));

vi.mock('../../../src/api/slots.js', () => ({
  mealLabel: (meal) =>
    ({
      breakfast: 'Breakfast',
      lunch: 'Lunch',
      aperitivo: 'Aperitivo',
      dinner: 'Dinner',
    }[meal] || String(meal)),
}));

vi.mock('../../../src/components/StaffSelect.jsx', () => ({
  default: ({ id, value, onChange, options, disabled, placeholder }) => (
    <select
      id={id}
      aria-label="Meal"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{placeholder || 'Choose a meal'}</option>
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  ),
}));

describe('StaffMenuEditor - Component Tests', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    menusApi.listMenus.mockResolvedValue([]);
    vi.stubGlobal('requestAnimationFrame', (cb) => {
      cb();
      return 0;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('validates empty fields before submit and creates a new menu via confirm modal', async () => {
    const user = userEvent.setup();
    const onBusyChange = vi.fn();
    menusApi.createMenu.mockResolvedValueOnce({ id: 1, name: 'Mountain Lunch' });

    render(<StaffMenuEditor onBusyChange={onBusyChange} />);

    expect(screen.getByRole('button', { name: /save menu/i })).toBeDisabled();
    expect(screen.getByText('Enter a menu name.')).toBeInTheDocument();
    expect(screen.getByText('Choose a meal.', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Write the menu content.')).toBeInTheDocument();
    expect(menusApi.createMenu).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Menu name'), 'Mountain Lunch');
    expect(screen.queryByText('Enter a menu name.')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Meal'), 'lunch');
    expect(screen.queryByText('Choose a meal.', { selector: 'p' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Write the menu content.')).toHaveLength(1);
    expect(screen.getByLabelText('Menu content')).toHaveAttribute('aria-invalid', 'true');
    await user.click(screen.getByRole('button', { name: 'Preview', exact: true }));
    expect(screen.getAllByText('Write the menu content.')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Both', exact: true }));
    await user.type(screen.getByLabelText('Menu content'), '**FIRST COURSES**\n- Polenta');

    expect(screen.getByText('EDELWEISS HUT · LUNCH')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /save menu/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Confirm new menu')).toBeInTheDocument();
    expect(within(dialog).getByText('Mountain Lunch')).toBeInTheDocument();
    expect(within(dialog).getByText('Lunch')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(menusApi.createMenu).toHaveBeenCalledWith({
        name: 'Mountain Lunch',
        meal: 'lunch',
        content: expect.stringContaining('Polenta'),
      });
    });

    expect(await screen.findByText('Mountain Lunch was saved successfully.')).toBeInTheDocument();
    expect(screen.getByLabelText('Menu name')).toHaveValue('');
    expect(screen.getByLabelText('Meal')).toHaveValue('');
    expect(screen.getByLabelText('Menu content')).toHaveValue('');
    expect(onBusyChange).toHaveBeenCalledWith(true);
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
  });

  it('shows save error message and details when creating a menu fails', async () => {
    const user = userEvent.setup();
    menusApi.createMenu.mockRejectedValueOnce({
      message: 'Failed to create menu.',
      details: [{ message: 'Name is too short' }, { message: '' }],
    });

    render(<StaffMenuEditor />);

    await user.type(screen.getByLabelText('Menu name'), 'A');
    await user.selectOptions(screen.getByLabelText('Meal'), 'lunch');
    await user.type(screen.getByLabelText('Menu content'), '- Soup');
    await user.click(screen.getByRole('button', { name: /save menu/i }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByText('Failed to create menu. Name is too short')).toBeInTheDocument();
  });

  it('handles errors without details and uses fallback menu name when save response omits name', async () => {
    const user = userEvent.setup();
    menusApi.createMenu
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockResolvedValueOnce({});

    render(<StaffMenuEditor />);

    await user.type(screen.getByLabelText('Menu name'), 'Alpine Plate');
    await user.selectOptions(screen.getByLabelText('Meal'), 'dinner');
    await user.type(screen.getByLabelText('Menu content'), '- Steak');

    await user.click(screen.getByRole('button', { name: /save menu/i }));
    let dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Network timeout')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /save menu/i }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText('Alpine Plate was saved successfully.')).toBeInTheDocument();
  });

  it('handles library load error with fallback message and retries cleanly', async () => {
    const user = userEvent.setup();
    menusApi.listMenus.mockRejectedValueOnce({}).mockResolvedValueOnce([]);

    render(<StaffMenuEditor />);

    expect(await screen.findByText(/Unable to verify menu names\./i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save menu/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(menusApi.listMenus).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.queryByText(/Unable to verify menu names\./i)).not.toBeInTheDocument()
    );
  });

  it('pre-populates initial menu data, allows keeping own name, and updates existing menu', async () => {
    const user = userEvent.setup();
    menusApi.listMenus.mockResolvedValue([
      { id: 9, name: 'Alpine Classics', meal: 'dinner' },
      { id: 10, name: 'Other Menu', meal: 'dinner' },
    ]);
    menusApi.updateMenu.mockResolvedValueOnce({ id: 9, name: 'Alpine Classics' });

    render(
      <StaffMenuEditor
        initial={{
          id: 9,
          name: 'Alpine Classics',
          meal: 'dinner',
          content: '<ul><li>Goulash</li></ul>',
          saveAsTemplate: true,
        }}
      />
    );

    expect(screen.getByRole('heading', { name: 'Edit menu' })).toBeInTheDocument();
    expect(screen.getByLabelText('Menu name')).toHaveValue('Alpine Classics');
    expect(screen.getByLabelText('Meal')).toBeDisabled();
    expect(screen.getByLabelText('Menu content')).toHaveValue('- Goulash');

    await user.click(screen.getByRole('button', { name: /save changes/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Confirm menu changes')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(menusApi.updateMenu).toHaveBeenCalledWith(9, {
        name: 'Alpine Classics',
        content: '<ul><li>Goulash</li></ul>',
      });
    });
  });

  it('rejects a duplicate library name before confirmation', async () => {
    const user = userEvent.setup();
    menusApi.listMenus.mockResolvedValue([{ id: 1, name: 'Hut dinner', meal: 'dinner' }]);

    render(<StaffMenuEditor />);

    await user.type(screen.getByLabelText('Menu name'), ' HUT DINNER ');
    await user.selectOptions(screen.getByLabelText('Meal'), 'dinner');
    await user.type(screen.getByLabelText('Menu content'), 'Soup');

    expect(screen.getByRole('button', { name: /save menu/i })).toBeDisabled();
    expect(
      await screen.findByText(/A reusable menu with this name already exists/)
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(menusApi.createMenu).not.toHaveBeenCalled();
  });

  it('does not save a slot edit when the confirmation or editor is cancelled, and saves via onSave when confirmed', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({ name: 'Hut dinner' });
    const onCancel = vi.fn();

    render(
      <StaffMenuEditor
        initial={{ id: 1, name: 'Hut dinner', meal: 'dinner', content: 'Soup' }}
        fixedMeal="dinner"
        slotScoped
        onSave={onSave}
        onCancel={onCancel}
      />
    );

    await user.click(screen.getByLabelText(/Also save as a reusable menu/i));
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    let dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onSave).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /save changes/i }));
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        name: 'Hut dinner',
        content: expect.stringContaining('Soup'),
        saveAsTemplate: true,
      });
    });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('supports formatting toolbar (selected, unselected, multiline), formatting guide toggle, example insertion, and view tabs', async () => {
    const user = userEvent.setup();

    render(<StaffMenuEditor />);

    const textarea = screen.getByLabelText('Menu content');

    await user.click(screen.getByRole('button', { name: 'Italic' }));
    expect(textarea).toHaveValue('*text*');

    await user.clear(textarea);
    await user.type(textarea, 'Soup');
    textarea.setSelectionRange(0, 4);
    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(textarea).toHaveValue('**Soup**');

    await user.click(screen.getByRole('button', { name: 'Bullet list' }));
    expect(textarea).toHaveValue('- **Soup**');

    await user.type(textarea, '\n1. Polenta\nBread');
    textarea.setSelectionRange(0, textarea.value.length);
    await user.click(screen.getByRole('button', { name: 'Sub-item (nested list)' }));
    expect(textarea).toHaveValue('  - **Soup**\n  - Polenta\n  - Bread');

    await user.click(screen.getByRole('button', { name: 'Formatting guide' }));
    expect(screen.getByText('How to write your menu')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '+ Insert example' }));
    expect(textarea.value).toContain('  - **Soup**');
    expect(textarea.value).toContain('**STARTERS**');
    expect(textarea.value).toContain('Apple strudel — €6.00');

    const previewTab = screen.getByRole('button', { name: 'Preview' });
    await user.click(previewTab);
    expect(previewTab).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByLabelText('Menu content')).not.toBeInTheDocument();

    const bothTab = screen.getByRole('button', { name: 'Both' });
    await user.click(bothTab);
    expect(bothTab).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Menu content')).toBeInTheDocument();

    const editorTab = screen.getByRole('button', { name: 'Editor' });
    await user.click(editorTab);
    expect(editorTab).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Menu content')).toBeInTheDocument();
  });

  it('supports slotScoped draft mode with saveAsTemplate, custom validation, and drawer mode', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue({ name: 'Slot Special' });
    const onCancel = vi.fn();
    const validateInput = vi.fn(() => {
      throw new Error('Custom validation failed');
    });

    const { rerender } = render(
      <StaffMenuEditor
        fixedMeal="lunch"
        slotScoped
        draft
        drawer
        validateInput={validateInput}
        onSave={onSave}
        onCancel={onCancel}
      />
    );

    expect(screen.getByText('Changes apply to this slot only.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editor' })).toHaveAttribute('aria-pressed', 'true');

    await user.type(screen.getByLabelText('Menu name'), 'Slot Special');
    await user.type(screen.getByLabelText('Menu content'), '- Tartiflette');

    expect(screen.getByRole('button', { name: /use this menu/i })).toBeDisabled();
    expect(screen.getByText('Custom validation failed')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    rerender(
      <StaffMenuEditor
        fixedMeal="lunch"
        slotScoped
        draft
        drawer
        onSave={onSave}
        onCancel={onCancel}
      />
    );

    await user.click(screen.getByLabelText(/Also save as a reusable menu/i));
    await user.click(screen.getByRole('button', { name: /use this menu/i }));

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        name: 'Slot Special',
        content: expect.stringContaining('Tartiflette'),
        saveAsTemplate: true,
      });
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
