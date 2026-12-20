import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import {
  HikeIcon,
  HikeHero,
  HikeBack,
  HikeSection,
  HikeError,
} from '../../../src/components/HikeUI.jsx';

describe('HikeUI Component Tests', () => {
  it('renders HikeIcon with custom class and falls back to mountain icon for unknown names', () => {
    const { container } = render(
      <div>
        <HikeIcon name="clock" className="custom-icon" />
        <HikeIcon name="unknown-icon" />
      </div>
    );

    const svgs = container.querySelectorAll('svg.eh-hike-icon');
    expect(svgs).toHaveLength(2);
    expect(svgs[0]).toHaveClass('eh-hike-icon', 'custom-icon');
    expect(svgs[0]).toHaveAttribute('aria-hidden', 'true');
    expect(svgs[1].querySelector('path')).toHaveAttribute('d', expect.stringContaining('M2 20 9 5'));
  });

  it('renders HikeHero with default and custom eyebrow, title, subtitle, and background image', () => {
    const { rerender } = render(
      <HikeHero title="Alpine Trails" subtitle="Plan your mountain route" />
    );

    expect(screen.getByText('YOUR ALPINE JOURNEY')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Alpine Trails' })).toBeInTheDocument();
    expect(screen.getByText('Plan your mountain route')).toBeInTheDocument();

    const header = screen.getByRole('banner');
    expect(header.style.backgroundImage).toContain('url(');

    rerender(
      <HikeHero
        eyebrow="HUT CATALOGUE"
        title="Refuge Routes"
        subtitle="Curated day hikes"
      />
    );
    expect(screen.getByText('HUT CATALOGUE')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Refuge Routes' })).toBeInTheDocument();
  });

  it('renders HikeBack link pointing to /my-hikes', () => {
    render(
      <MemoryRouter>
        <HikeBack />
      </MemoryRouter>
    );

    const backLink = screen.getByRole('link', { name: /back to my hikes/i });
    expect(backLink).toBeInTheDocument();
    expect(backLink).toHaveAttribute('href', '/my-hikes');
  });

  it('renders HikeSection with and without an icon tile and renders children', () => {
    const { container, rerender } = render(
      <HikeSection title="Route Details" subtitle="Starting point and elevation">
        <p>Section content</p>
      </HikeSection>
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Route Details' })).toBeInTheDocument();
    expect(screen.getByText('Starting point and elevation')).toBeInTheDocument();
    expect(screen.getByText('Section content')).toBeInTheDocument();
    expect(container.querySelector('.eh-hike-icon-tile')).not.toBeInTheDocument();

    rerender(
      <HikeSection title="Timing" subtitle="Estimated walk" icon="clock">
        <span>3 hours</span>
      </HikeSection>
    );

    expect(container.querySelector('.eh-hike-icon-tile')).toBeInTheDocument();
    expect(screen.getByText('3 hours')).toBeInTheDocument();
  });

  it('renders HikeError alert and triggers retry callback only when provided', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<HikeError message="Could not load hikes." />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load hikes.');
    expect(alert).toHaveClass('eh-field-error');
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();

    const onRetry = vi.fn();
    rerender(<HikeError message="Network timeout." retry={onRetry} />);

    const retryButton = screen.getByRole('button', { name: /try again/i });
    await user.click(retryButton);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});