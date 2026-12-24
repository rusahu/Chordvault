import { render, screen, fireEvent } from '@testing-library/react';
import { KeyPicker } from '../KeyPicker';
import { describe, it, expect, vi } from 'vitest';

describe('KeyPicker', () => {
  const onPickKey = vi.fn();
  const onSaveOnline = vi.fn();
  const onSaveLocal = vi.fn();

  it('renders all 12 keys when visible', () => {
    render(<KeyPicker currentKey="G" onPickKey={onPickKey} />);
    const keys = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
    keys.forEach(k => {
      expect(screen.getByText(k)).toBeDefined();
    });
  });

  it('highlights the active key', () => {
    render(<KeyPicker currentKey="G" onPickKey={onPickKey} />);
    const activeBtn = screen.getByRole('button', { name: 'G' });
    expect(activeBtn).toHaveAttribute('aria-pressed', 'true');
  });

  const props = { currentKey: 'A', onPickKey };

  it('shows both available save options for a modified key', () => {
    render(<KeyPicker {...props} isModified onSaveOnline={onSaveOnline} onSaveLocal={onSaveLocal} />);
    expect(screen.getByText('Save this key?')).toBeInTheDocument();
    expect(screen.getByText('SAVE (Online)')).toBeInTheDocument();
    expect(screen.getByText('Save (Local)')).toBeInTheDocument();
  });

  it('saves online when only online saving is available', () => {
    render(<KeyPicker {...props} isModified onSaveOnline={onSaveOnline} />);
    fireEvent.click(screen.getByText('SAVE (Online)'));
    expect(onSaveOnline).toHaveBeenCalledOnce();
  });

  it('saves locally when only local saving is available', () => {
    render(<KeyPicker {...props} isModified onSaveLocal={onSaveLocal} />);
    fireEvent.click(screen.getByText('Save (Local)'));
    expect(onSaveLocal).toHaveBeenCalledOnce();
  });

  it('hides save options for an unchanged key', () => {
    render(<KeyPicker {...props} isModified={false} onSaveOnline={onSaveOnline} onSaveLocal={onSaveLocal} />);
    expect(screen.queryByText('Save this key?')).toBeNull();
  });
});
