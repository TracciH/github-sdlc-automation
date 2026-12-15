import { useState, type FormEvent } from 'react';
import { FinanceError } from '../../domain/errors';
import { validateSymbol } from '../../domain/metrics';

interface SymbolSelectorProps {
  /** Currently charted symbol, or null when none is selected. */
  selected: string | null;
  onSelect: (symbol: string) => void;
  onClear: () => void;
}

const INPUT_ID = 'custom-symbol-input';
const MESSAGE_ID = 'custom-symbol-message';

/** Text field that validates a ticker symbol before handing it to the dashboard. */
export function SymbolSelector({ selected, onSelect, onClear }: SymbolSelectorProps) {
  const [input, setInput] = useState('');
  const [message, setMessage] = useState<string | undefined>();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (input.trim() === '') {
      setMessage('Enter a ticker symbol, for example AAPL.');
      return;
    }
    try {
      onSelect(validateSymbol(input));
      setMessage(undefined);
    } catch (error) {
      if (!(error instanceof FinanceError)) throw error;
      setMessage('That is not a valid ticker symbol. Use up to 12 letters, numbers, or . - ^ =');
    }
  }

  function handleClear() {
    setInput('');
    setMessage(undefined);
    onClear();
  }

  return (
    <form className="symbol-form" onSubmit={handleSubmit} noValidate>
      <label htmlFor={INPUT_ID}>Ticker symbol</label>
      <input
        id={INPUT_ID}
        type="text"
        value={input}
        maxLength={12}
        autoComplete="off"
        spellCheck={false}
        placeholder="e.g. AAPL"
        aria-invalid={message !== undefined}
        aria-describedby={message ? MESSAGE_ID : undefined}
        onChange={(event) => setInput(event.target.value)}
      />
      <button type="submit">Show chart</button>
      {selected && (
        <button type="button" onClick={handleClear}>
          Clear
        </button>
      )}
      {message && (
        <p id={MESSAGE_ID} role="alert" className="field-error">
          {message}
        </p>
      )}
    </form>
  );
}
