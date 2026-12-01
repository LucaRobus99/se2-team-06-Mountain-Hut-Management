import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PasswordInput from '../../../src/components/PasswordInput.jsx';

describe('PasswordInput', () => {
  it('starts masked and toggles each field independently without submitting', async () => {
    render(<><label htmlFor="one">Current password</label><PasswordInput id="one" value="test-only" readOnly/><label htmlFor="two">New password</label><PasswordInput id="two" value="test-two" readOnly/></>);
    const one=screen.getByLabelText('Current password');
    const two=screen.getByLabelText('New password');
    expect(one).toHaveAttribute('type','password');
    await userEvent.click(screen.getAllByRole('button',{name:'Show password'})[0]);
    expect(one).toHaveAttribute('type','text');
    expect(two).toHaveAttribute('type','password');
    await userEvent.click(screen.getByRole('button',{name:'Hide password'}));
    expect(one).toHaveAttribute('type','password');
  });
});
