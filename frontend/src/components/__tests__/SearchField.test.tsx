import { fireEvent, render, screen } from '@testing-library/react';
import { SearchField } from '../SearchField';

describe('SearchField', () => {
  it('has no clear button while empty', () => {
    render(<SearchField label="Search setlists" value="" onChange={vi.fn()} onSearch={vi.fn()} onClear={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('clears a nonempty search on click', () => {
    const onClear = vi.fn();
    render(<SearchField label="Search setlists" value="grace" onChange={vi.fn()} onSearch={vi.fn()} onClear={onClear} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it('searches on Enter and reports typing', () => {
    const onSearch = vi.fn();
    const onChange = vi.fn();
    render(<SearchField label="Search setlists" value="" onChange={onChange} onSearch={onSearch} onClear={vi.fn()} />);
    const input = screen.getByRole('searchbox', { name: 'Search setlists' });
    fireEvent.change(input, { target: { value: 'well' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('well');
    expect(onSearch).toHaveBeenCalled();
  });
});
