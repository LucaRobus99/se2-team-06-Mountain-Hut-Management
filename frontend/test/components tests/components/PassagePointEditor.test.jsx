import { describe, it, expect, vi } from 'vitest';
import { render as renderWithTestingLibrary, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import userEvent from '@testing-library/user-event';
import PassagePointEditor from '../../../src/components/PassagePointEditor.jsx';

const render = (ui) => renderWithTestingLibrary(ui, { wrapper: MemoryRouter });

describe('PassagePointEditor Component Tests', () => {
  it('renders fixed hut departure, address and fallback destination when empty', () => {
    const onChange = vi.fn();
    render(
      <PassagePointEditor
        points={[]}
        departureLocation=""
        destination=""
        onChange={onChange}
      />
    );

    expect(screen.getByText('Edelweiss Hut')).toBeInTheDocument();
    expect(screen.getByText('Your destination')).toBeInTheDocument();
    expect(screen.getByText(/Streda Mastlè 64/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find us' })).toHaveAttribute('href', '/find-us');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(
      screen.getByText(/0 intermediate points · You can leave this section empty/i)
    ).toBeInTheDocument();
  });

  it('adds a passage point with generated key and empty name, then updates and removes it', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <PassagePointEditor
        points={[]}
        departureLocation="  Refuge Alpha  "
        destination="  Summit Peak  "
        onChange={onChange}
      />
    );

    expect(screen.getByText('Edelweiss Hut')).toBeInTheDocument();
    expect(screen.getByText('Summit Peak')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /add passage point/i }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const addedPoints = onChange.mock.calls[0][0];
    expect(addedPoints).toHaveLength(1);
    expect(addedPoints[0].name).toBe('');
    expect(typeof addedPoints[0].key).toBe('string');

    onChange.mockClear();
    rerender(
      <PassagePointEditor
        points={[{ key: 'p-1', name: '' }]}
        departureLocation="Refuge Alpha"
        destination="Summit Peak"
        onChange={onChange}
      />
    );

    expect(
      screen.getByText(/1 intermediate point · You can leave this section empty/i)
    ).toBeInTheDocument();

    const input = screen.getByLabelText(/point name/i);
    fireEvent.change(input, { target: { value: 'Colle del Lago' } });
    expect(onChange).toHaveBeenCalledWith([{ key: 'p-1', name: 'Colle del Lago' }]);

    onChange.mockClear();
    await user.click(screen.getByRole('button', { name: /remove passage point 1/i }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('moves passage points up and down and respects boundary disabled buttons', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const points = [
      { key: 'a', name: 'First Stop' },
      { key: 'b', name: 'Second Stop' },
      { key: 'c', name: 'Third Stop' },
    ];

    render(
      <PassagePointEditor
        points={points}
        departureLocation="Hut"
        destination="Peak"
        onChange={onChange}
      />
    );

    expect(screen.getByRole('button', { name: /move passage point 1 up/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /move passage point 3 down/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /move passage point 2 up/i }));
    expect(onChange).toHaveBeenLastCalledWith([points[1], points[0], points[2]]);

    await user.click(screen.getByRole('button', { name: /move passage point 2 down/i }));
    expect(onChange).toHaveBeenLastCalledWith([points[0], points[2], points[1]]);
  });

  it('shows a status warning for repeated point names unless an error is shown for that field', () => {
    const { rerender } = render(
      <PassagePointEditor
        points={[
          { key: '1', name: 'Alpine Lake' },
          { key: '2', name: '  alpine lake ' },
        ]}
        departureLocation="Hut"
        destination="Peak"
        onChange={() => {}}
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      /this point appears earlier in your itinerary/i
    );

    rerender(
      <PassagePointEditor
        points={[
          { key: '1', name: 'Alpine Lake' },
          { key: '2', name: 'alpine lake' },
        ]}
        departureLocation="Hut"
        destination="Peak"
        errors={{ 'passages.1.name': 'Duplicate stop not allowed' }}
        onChange={() => {}}
      />
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const secondInput = screen.getAllByLabelText(/point name/i)[1];
    expect(secondInput).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Duplicate stop not allowed');
  });

  it('renders collection-level passage errors and disables controls when disabled is true', () => {
    render(
      <PassagePointEditor
        points={[{ key: '1', name: 'Stop A' }]}
        departureLocation="Hut"
        destination="Peak"
        errors={{ passages: 'At least one valid point is required' }}
        onChange={() => {}}
        disabled
      />
    );

    expect(screen.getByRole('alert')).toHaveTextContent('At least one valid point is required');
    expect(screen.getByRole('button', { name: /add passage point/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /move passage point 1 up/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /move passage point 1 down/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /remove passage point 1/i })).toBeDisabled();
    expect(screen.getByLabelText(/point name/i)).toBeDisabled();
  });
});