import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { FinanceError } from '../../domain/errors';
import { MAX_SEARCH_LENGTH, validateSymbol } from '../../domain/metrics';
import type { SymbolSuggestion } from '../../domain/types';
import { useSymbolSearch } from '../../hooks/useSymbolSearch';

interface SymbolSelectorProps {
  /** Currently charted symbol, or null when none is selected. */
  selected: string | null;
  onSelect: (symbol: string) => void;
  onClear: () => void;
}

const INPUT_ID = 'custom-symbol-input';
const MESSAGE_ID = 'custom-symbol-message';

/**
 * Text field with company suggestions (ARIA combobox). Typing a full ticker and pressing
 * "Show chart" still works on its own; suggestions are only a convenience.
 */
export function SymbolSelector({ selected, onSelect, onClear }: SymbolSelectorProps) {
  const [input, setInput] = useState('');
  const [message, setMessage] = useState<string | undefined>();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();
  const statusId = useId();

  // Nothing is searched while the list is closed (for example right after choosing a suggestion).
  const search = useSymbolSearch(open ? input : '');
  const suggestions = search.suggestions;
  const listVisible = open && search.status === 'done' && suggestions.length > 0;
  const active = listVisible && activeIndex < suggestions.length ? activeIndex : -1;
  const optionId = (index: number) => `${listId}-option-${index}`;

  let statusText: string | undefined;
  let statusVisible = false;
  if (open && search.status === 'done') {
    if (suggestions.length === 0) {
      statusText = 'No matching companies. You can still type a ticker symbol.';
      statusVisible = true;
    } else {
      statusText = `${suggestions.length} suggestion${suggestions.length === 1 ? '' : 's'} available.`;
    }
  } else if (open && search.status === 'error') {
    statusText = 'Suggestions are unavailable. You can still type a ticker symbol.';
    statusVisible = true;
  }

  function chooseSuggestion(suggestion: SymbolSuggestion) {
    setInput(suggestion.symbol);
    setOpen(false);
    setActiveIndex(-1);
    setMessage(undefined);
    onSelect(suggestion.symbol);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOpen(false);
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

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!open) {
        if (input.trim() !== '') {
          event.preventDefault();
          setOpen(true);
        }
        return;
      }
      if (!listVisible) return;
      event.preventDefault();
      const count = suggestions.length;
      setActiveIndex(event.key === 'ArrowDown' ? (active + 1) % count : active <= 0 ? count - 1 : active - 1);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === 'Enter' && active >= 0) {
      const suggestion = suggestions[active];
      if (suggestion) {
        event.preventDefault();
        chooseSuggestion(suggestion);
      }
    }
  }

  function handleClear() {
    setInput('');
    setMessage(undefined);
    setOpen(false);
    setActiveIndex(-1);
    onClear();
  }

  return (
    <form className="symbol-form" onSubmit={handleSubmit} noValidate>
      <label htmlFor={INPUT_ID}>Ticker symbol</label>
      <div className="symbol-combobox">
        <input
          id={INPUT_ID}
          type="text"
          role="combobox"
          value={input}
          maxLength={MAX_SEARCH_LENGTH}
          autoComplete="off"
          spellCheck={false}
          placeholder="Company or ticker, e.g. AAPL"
          aria-autocomplete="list"
          aria-expanded={listVisible}
          aria-controls={listVisible ? listId : undefined}
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          aria-invalid={message !== undefined}
          aria-describedby={[message ? MESSAGE_ID : '', statusText ? statusId : ''].filter(Boolean).join(' ') || undefined}
          onChange={(event) => {
            setInput(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => setOpen(false)}
        />
        {listVisible && (
          <ul id={listId} role="listbox" aria-label="Company suggestions" className="suggestion-list">
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.symbol}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                className={index === active ? 'suggestion suggestion--active' : 'suggestion'}
                // Keep focus in the input so the click is not lost to a blur first.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseSuggestion(suggestion)}
              >
                <span className="suggestion-symbol">{suggestion.symbol}</span>
                <span className="suggestion-name">{suggestion.name}</span>
                {suggestion.exchange && <span className="suggestion-exchange">{suggestion.exchange}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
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
      {statusText && (
        <p id={statusId} role="status" className={statusVisible ? 'suggest-status' : 'visually-hidden'}>
          {statusText}
        </p>
      )}
    </form>
  );
}
