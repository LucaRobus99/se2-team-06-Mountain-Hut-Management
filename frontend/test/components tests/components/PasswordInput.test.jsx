import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PasswordInput, { PasswordEye } from '../../../src/components/PasswordInput.jsx';

describe('PasswordInput & PasswordEye - Component Tests', () => {
  it('renders password input hidden by default and toggles visibility on button click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { container } = render(
      <PasswordInput
        id="login-password"
        name="password"
        placeholder="Enter password"
        value="secret123"
        onChange={onChange}
      />
    );

    const input = screen.getByPlaceholderText('Enter password');
    expect(input).toHaveAttribute('id', 'login-password');
    expect(input).toHaveAttribute('name', 'password');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveValue('secret123');
    expect(input).not.toBeDisabled();

    // Diagonal slash path is absent when hidden
    expect(container.querySelector('svg path[d="m3 3 18 18"]')).not.toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: 'Show password' });
    expect(toggleBtn).toHaveAttribute('type', 'button');
    expect(toggleBtn).toHaveAttribute('aria-controls', 'login-password');
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(toggleBtn).not.toBeDisabled();

    await user.click(toggleBtn);

    expect(input).toHaveAttribute('type', 'text');
    expect(toggleBtn).toHaveAttribute('aria-label', 'Hide password');
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('svg path[d="m3 3 18 18"]')).toBeInTheDocument();

    await user.click(toggleBtn);

    expect(input).toHaveAttribute('type', 'password');
    expect(toggleBtn).toHaveAttribute('aria-label', 'Show password');
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(container.querySelector('svg path[d="m3 3 18 18"]')).not.toBeInTheDocument();
  });

  it('disables both input and toggle button when disabled is true', async () => {
    const user = userEvent.setup();

    render(
      <PasswordInput
        id="disabled-password"
        placeholder="Disabled field"
        value="abc"
        disabled
      />
    );

    const input = screen.getByPlaceholderText('Disabled field');
    const toggleBtn = screen.getByRole('button', { name: 'Show password' });

    expect(input).toBeDisabled();
    expect(toggleBtn).toBeDisabled();

    await user.click(toggleBtn);
    expect(input).toHaveAttribute('type', 'password');
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('renders PasswordEye directly with visible prop', () => {
    const { container, rerender } = render(<PasswordEye />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('svg path[d="m3 3 18 18"]')).not.toBeInTheDocument();

    rerender(<PasswordEye visible />);
    expect(container.querySelector('svg path[d="m3 3 18 18"]')).toBeInTheDocument();
  });
});
