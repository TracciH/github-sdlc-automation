import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SymbolSelector } from './SymbolSelector';

function setup(selected: string | null = null) {
  const onSelect = vi.fn();
  const onClear = vi.fn();
  const user = userEvent.setup();
  render(<SymbolSelector selected={selected} onSelect={onSelect} onClear={onClear} />);
  return { onSelect, onClear, user };
}

describe('SymbolSelector', () => {
  it('submits a normalized symbol', async () => {
    const { onSelect, user } = setup();
    await user.type(screen.getByLabelText('Ticker symbol'), '  aapl ');
    await user.click(screen.getByRole('button', { name: 'Show chart' }));
    expect(onSelect).toHaveBeenCalledWith('AAPL');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('submits with the Enter key', async () => {
    const { onSelect, user } = setup();
    await user.type(screen.getByLabelText('Ticker symbol'), 'msft{Enter}');
    expect(onSelect).toHaveBeenCalledWith('MSFT');
  });

  it('asks for input when the field is empty', async () => {
    const { onSelect, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Show chart' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a ticker symbol');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each(['<script>', 'AB CD', "IBM'; DROP"])('rejects %j with a clear message', async (value) => {
    const { onSelect, user } = setup();
    const input = screen.getByLabelText('Ticker symbol');
    await user.type(input, value);
    await user.click(screen.getByRole('button', { name: 'Show chart' }));
    expect(screen.getByRole('alert')).toHaveTextContent('not a valid ticker symbol');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('clears the error after a valid submit', async () => {
    const { onSelect, user } = setup();
    const input = screen.getByLabelText('Ticker symbol');
    await user.type(input, '<x>{Enter}');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'ibm{Enter}');
    expect(onSelect).toHaveBeenCalledWith('IBM');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hides Clear until a symbol is selected', () => {
    setup(null);
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
  });

  it('calls onClear and empties the field', async () => {
    const { onClear, user } = setup('AAPL');
    const input = screen.getByLabelText('Ticker symbol');
    await user.type(input, 'aapl');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalledOnce();
    expect(input).toHaveValue('');
  });
});
