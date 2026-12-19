import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MenuDrawer, MenuPreviewDrawer } from '../../../src/components/MenuDrawer.jsx';

const offcanvasPropsSpy = vi.fn();
const headerPropsSpy = vi.fn();

vi.mock('react-bootstrap', () => {
  const Offcanvas = ({ children, onHide, className, ...rest }) => {
    offcanvasPropsSpy({ onHide, className, ...rest });
    return (
      <div data-testid="offcanvas" className={className}>
        {children}
        {onHide && (
          <button type="button" data-testid="trigger-hide" onClick={onHide}>
            Hide
          </button>
        )}
      </div>
    );
  };

  Offcanvas.Header = ({ children, closeButton, ...rest }) => {
    headerPropsSpy({ closeButton, ...rest });
    return (
      <div data-testid="offcanvas-header">
        {children}
        {closeButton && (
          <button
            type="button"
            aria-label="Close"
            onClick={() => offcanvasPropsSpy.mock.calls.at(-1)?.[0]?.onHide?.()}
          >
            ×
          </button>
        )}
      </div>
    );
  };

  Offcanvas.Title = ({ children, as: Component = 'div' }) => (
    <Component data-testid="offcanvas-title">{children}</Component>
  );

  Offcanvas.Body = ({ children, ref }) => (
    <div ref={ref} data-testid="offcanvas-body">
      {children}
    </div>
  );

  return { Offcanvas };
});

vi.mock('../../../src/api/slots.js', () => ({
  mealLabel: (meal) => (meal === 'lunch' ? 'Lunch' : String(meal)),
}));

describe('MenuDrawer & MenuPreviewDrawer - Component Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('MenuDrawer', () => {
    it('renders title, eyebrow, children, and standard non-wide Offcanvas props', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();

      render(
        <MenuDrawer title="Edit Menu" onClose={onClose}>
          <p>Drawer inner content</p>
        </MenuDrawer>
      );

      expect(screen.getByText('Service planning')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Edit Menu' })).toBeInTheDocument();
      expect(screen.getByText('Drawer inner content')).toBeInTheDocument();

      const offcanvas = screen.getByTestId('offcanvas');
      expect(offcanvas).toHaveClass('staff-menu-drawer');
      expect(offcanvas).not.toHaveClass('is-editor');

      expect(offcanvasPropsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          show: true,
          placement: 'end',
          backdrop: true,
          keyboard: true,
          enforceFocus: true,
        })
      );
      expect(headerPropsSpy).toHaveBeenCalledWith(
        expect.objectContaining({ closeButton: true })
      );

      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(onClose).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('trigger-hide'));
      expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('applies wide editor mode props and allows closing without saving', async () => {
      const onClose = vi.fn();

      render(
        <MenuDrawer title="Wide Editor" onClose={onClose} wide>
          <div>Editor Form</div>
        </MenuDrawer>
      );

      const offcanvas = screen.getByTestId('offcanvas');
      expect(offcanvas).toHaveClass('staff-menu-drawer', 'is-editor');
      expect(offcanvasPropsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          backdrop: 'static',
          keyboard: false,
          enforceFocus: false,
        })
      );
      expect(headerPropsSpy).toHaveBeenCalledWith(
        expect.objectContaining({ closeButton: true })
      );
      await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Editor Form')).toBeInTheDocument();
    });

    it('supports management mode, resets scrollTop when title changes, and renders subtitle and publicMenu class', () => {
      const onClose = vi.fn();
      const { rerender } = render(
        <MenuDrawer
          title="First View"
          subtitle={<span>Lunch · 12:00–14:00</span>}
          eyebrow="Hut menus"
          management
          publicMenu
          onClose={onClose}
        >
          <div>Management Content</div>
        </MenuDrawer>
      );

      const offcanvas = screen.getByTestId('offcanvas');
      expect(offcanvas).toHaveClass('is-management', 'eh-public-menu-drawer');
      expect(screen.getByText('Hut menus')).toBeInTheDocument();
      expect(screen.getByText('Lunch · 12:00–14:00')).toBeInTheDocument();

      const body = screen.getByTestId('offcanvas-body');
      body.scrollTop = 240;

      rerender(
        <MenuDrawer
          title="Second View"
          subtitle={<span>Lunch · 12:00–14:00</span>}
          eyebrow="Hut menus"
          management
          publicMenu
          onClose={onClose}
        >
          <div>Management Content</div>
        </MenuDrawer>
      );

      expect(body.scrollTop).toBe(0);
    });

    it('hides close button and blocks onClose when busy or suspended', () => {
      const onClose = vi.fn();
      const { rerender } = render(
        <MenuDrawer title="Saving..." onClose={onClose} busy>
          <div>Saving</div>
        </MenuDrawer>
      );

      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('trigger-hide'));
      expect(onClose).not.toHaveBeenCalled();

      rerender(
        <MenuDrawer title="Suspended" onClose={onClose} suspended>
          <div>Suspended</div>
        </MenuDrawer>
      );

      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('trigger-hide'));
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe('MenuPreviewDrawer', () => {
    it('renders preview with formatted meal label in kicker and renders MenuContent', () => {
      const onClose = vi.fn();
      const menu = {
        name: 'Alpine Feast',
        meal: 'lunch',
        content: '<p>Polenta and stew</p>',
      };

      const { container } = render(<MenuPreviewDrawer menu={menu} onClose={onClose} />);

      expect(screen.getByRole('heading', { name: 'Menu preview' })).toBeInTheDocument();
      expect(screen.getByText('EDELWEISS HUT · LUNCH')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Alpine Feast' })).toBeInTheDocument();
      expect(container.querySelector('.menu-rich-content')).toHaveTextContent('Polenta and stew');
    });

    it('renders kicker without meal suffix when meal is omitted', () => {
      const onClose = vi.fn();
      const menu = {
        name: 'Simple Menu',
        meal: null,
        content: 'Soup',
      };

      render(<MenuPreviewDrawer menu={menu} onClose={onClose} />);

      expect(screen.getByText('EDELWEISS HUT')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Simple Menu' })).toBeInTheDocument();
    });
  });
});
