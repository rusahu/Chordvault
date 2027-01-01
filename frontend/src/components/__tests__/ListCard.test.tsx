import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from '@mantine/core';
import { ListCard } from '../ListCard';

const renderCard = (props: Partial<React.ComponentProps<typeof ListCard>> = {}) => {
  const onClick = vi.fn();
  const utils = render(<ListCard title="Amazing Grace" meta="John Newton" onClick={onClick} {...props} />);
  return { onClick, ...utils };
};

describe('ListCard', () => {
  it('leaves the meta colour to CSS so a hovered card can brighten it', () => {
    renderCard();
    expect(screen.getByText('John Newton').style.color).toBe('');
  });

  it('shows the title and meta', () => {
    renderCard();
    expect(screen.getByText('Amazing Grace')).toBeInTheDocument();
    expect(screen.getByText('John Newton')).toBeInTheDocument();
  });

  it('uses a native button for keyboard activation alongside other actions', async () => {
    const user = userEvent.setup();
    const edit = vi.fn();
    const { onClick, container } = renderCard({ actions: <Button onClick={edit}>Edit</Button> });
    const primary = screen.getByRole('button', { name: 'Amazing Grace' });
    expect(primary.tagName).toBe('BUTTON');
    expect(container.querySelector('button button, [role="button"] button')).toBeNull();
    await user.tab();
    expect(primary).toHaveFocus();
    await user.keyboard('{Enter} ');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(edit).toHaveBeenCalledOnce();
  });

  it('renders no actions row when every action is hidden', () => {
    const { container } = renderCard({ actions: [false, null, undefined] });
    expect(container.querySelector('.song-card-actions')).toBeNull();
  });

  it('renders the actions row when an action is present', () => {
    const { container } = renderCard({ actions: [false, <Button key="play">Play</Button>] });
    expect(container.querySelector('.song-card-actions')).toHaveTextContent('Play');
  });
});
