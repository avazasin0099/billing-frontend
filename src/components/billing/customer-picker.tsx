import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, User, UserPlus, UserRound, X } from 'lucide-react';
import { api } from '@/services/api-client';
import { cn, formatCurrency } from '@/lib/utils';
import type { Customer } from '@/types';

const SEARCH_DELAY_MS = 250;
const RESULT_LIMIT = 20;

type Option =
  | { kind: 'walkin'; id: string }
  | { kind: 'customer'; id: string; customer: Customer }
  | { kind: 'create'; id: string };

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';

/** Bold the part of `text` that matches the search term (case-insensitive). */
const Highlight: React.FC<{ text: string; term: string }> = ({ text, term }) => {
  const t = term.trim();
  if (!t) return <>{text}</>;
  const i = text.toLowerCase().indexOf(t.toLowerCase());
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-primary-soft px-0.5 font-semibold text-accent">{text.slice(i, i + t.length)}</mark>
      {text.slice(i + t.length)}
    </>
  );
};

const DueBadge: React.FC<{ amount: number }> = ({ amount }) =>
  amount > 0 ? (
    <span className="shrink-0 rounded-full border border-warning/25 bg-warning-soft px-2 py-0.5 text-xs font-semibold tabular-nums text-warning">
      Due {formatCurrency(amount)}
    </span>
  ) : null;

/**
 * Searchable customer picker for the POS (ARIA combobox).
 * - Every list is fetched from the server (GET /parties/customers): on open, the first customers by
 *   name; while typing, a search by name, mobile or GSTIN (debounced).
 * - Offline, it filters the customers cached on this device instead.
 * - The last option adds a new customer, prefilled with what was typed.
 */
export const CustomerPicker: React.FC<{
  /** Customers already loaded (and cached) on this device. */
  customers: Customer[];
  selectedId: string;
  onSelect: (customer: Customer | null) => void;
  /** Open the "new customer" form; `prefill` is what the cashier typed. */
  onCreateNew: (prefill: string) => void;
  /** Ref the page uses to open the picker from a keyboard shortcut. */
  openRef?: React.MutableRefObject<(() => void) | null>;
}> = ({ customers, selectedId, onSelect, onCreateNew, openRef }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Customer[] | null>(null); // null = not searched yet
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const requestSeq = useRef(0);
  const listId = useId();

  const selected = customers.find((c) => c.id === selectedId) || null;
  const term = query.trim();

  const openPicker = () => {
    setOpen(true);
    setQuery('');
    setResults(null);
    setActive(0);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  if (openRef) openRef.current = openPicker;

  // Every list comes from the server: GET /parties/customers?search=…&limit=…
  // (no search term = the first customers by name). Debounced while typing; stale
  // responses are dropped by sequence number. Offline, it falls back to this device's list.
  useEffect(() => {
    if (!open) return;
    const seq = ++requestSeq.current;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api.get('/parties/customers', term ? { search: term, limit: RESULT_LIMIT } : { limit: RESULT_LIMIT });
        if (seq !== requestSeq.current) return;
        setResults((data?.customers || data || []) as Customer[]);
        setOffline(false);
      } catch {
        if (seq !== requestSeq.current) return;
        // Offline or server down: search what this device already has.
        const t = term.toLowerCase();
        setResults(
          customers
            .filter((c) => !t || [c.name, c.phone, c.gstin].some((v) => v?.toLowerCase().includes(t)))
            .slice(0, RESULT_LIMIT)
        );
        setOffline(true);
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    }, term ? SEARCH_DELAY_MS : 0);
    return () => window.clearTimeout(timer);
    // `customers` is only the offline fallback; it must not trigger a new request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term, open]);

  const options: Option[] = useMemo(() => {
    const found = (results || []).map((c) => ({ kind: 'customer' as const, id: c.id, customer: c }));
    return term
      ? [...found, { kind: 'create', id: 'create' }]
      : [{ kind: 'walkin', id: 'walkin' }, ...found, { kind: 'create', id: 'create' }];
  }, [term, results]);

  useEffect(() => setActive(0), [term, results]);

  // Keep the highlighted option in view.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const choose = (opt: Option) => {
    setOpen(false);
    if (opt.kind === 'walkin') onSelect(null);
    else if (opt.kind === 'customer') onSelect(opt.customer);
    else onCreateNew(term);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(options.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // While a search is still running, Enter waits rather than jumping to "Add new".
      if (loading) return;
      const opt = options[active];
      if (opt) choose(opt);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const optionId = (i: number) => `${listId}-opt-${i}`;
  const customerCount = options.filter((o) => o.kind === 'customer').length;

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      {open ? (
        <div className="flex h-10 touch:h-11 items-center gap-2 rounded-control border border-primary bg-surface px-3 ring-2 ring-ring/25">
          {loading ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-fg-subtle" aria-hidden="true" />
          ) : (
            <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
          )}
          <input
            ref={inputRef}
            role="combobox"
            aria-label="Search customer by name, mobile or GSTIN"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={options[active] ? optionId(active) : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Name, mobile or GSTIN"
            autoComplete="off"
            spellCheck={false}
            className="h-full min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-fg-subtle focus:outline-none"
          />
          <kbd>Esc</kbd>
        </div>
      ) : (
        <div className="relative">
          <button
            type="button"
            onClick={openPicker}
            aria-haspopup="listbox"
            aria-label={selected ? `Customer: ${selected.name}. Change customer` : 'Walk-in customer. Search customer'}
            className={cn(
              'flex h-10 touch:h-11 w-full items-center gap-2.5 rounded-control border bg-surface pl-2 pr-3 text-left text-sm transition-colors duration-150 hover:border-fg-subtle',
              selected ? 'border-primary/40' : 'border-border-strong'
            )}
          >
            {selected ? (
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-accent">
                {initialsOf(selected.name)}
              </span>
            ) : (
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-subtle">
                <User className="size-4" aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate font-medium text-fg">{selected ? selected.name : 'Walk-in customer'}</span>
              <span className="block truncate text-xs text-fg-subtle">
                {selected ? selected.phone || 'No mobile number' : 'Search or add a customer'}
              </span>
            </span>
            {selected && <DueBadge amount={Number(selected.currentBalance)} />}
            {!selected && <kbd>F3</kbd>}
            <ChevronDown className={cn('size-4 shrink-0 text-fg-subtle', selected && 'mr-7')} aria-hidden="true" />
          </button>
          {selected && (
            <button
              type="button"
              onClick={() => onSelect(null)}
              aria-label="Remove customer (bill as walk-in)"
              title="Remove customer"
              className="absolute right-1 top-1/2 flex size-8 touch:size-11 -translate-y-1/2 items-center justify-center rounded-control text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-card border border-border bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-3 py-2 text-xs text-fg-subtle">
            <span aria-live="polite">
              {loading
                ? term
                  ? 'Searching…'
                  : 'Loading customers…'
                : term
                  ? `${customerCount} ${customerCount === 1 ? 'match' : 'matches'}${offline ? ' on this device (offline)' : ''}`
                  : `Customers${offline ? ' on this device (offline)' : ''}`}
            </span>
            <span className="hidden items-center gap-1 sm:flex">
              <kbd>↑</kbd>
              <kbd>↓</kbd> to move, <kbd>Enter</kbd> to pick
            </span>
          </div>

          <ul ref={listRef} id={listId} role="listbox" aria-label="Customers" className="max-h-72 overflow-y-auto p-1">
            {options.map((opt, i) => {
              const isActive = i === active;
              const base = cn(
                'flex w-full cursor-pointer items-center gap-3 rounded-control px-2.5 py-2 text-sm',
                isActive ? 'bg-surface-2' : 'hover:bg-surface-2/60'
              );
              const common = {
                id: optionId(i),
                'data-index': i,
                role: 'option' as const,
                onMouseEnter: () => setActive(i),
                // mousedown (not click) so the input doesn't lose focus first
                onMouseDown: (e: React.MouseEvent) => {
                  e.preventDefault();
                  choose(opt);
                },
              };

              if (opt.kind === 'walkin') {
                return (
                  <li key="walkin" {...common} aria-selected={!selectedId} className={base}>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-fg-subtle">
                      <UserRound className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-fg">Walk-in customer</span>
                      <span className="block text-xs text-fg-subtle">No name on the bill. Paid in full only.</span>
                    </span>
                    {!selectedId && <span className="text-xs font-semibold text-accent">Selected</span>}
                  </li>
                );
              }

              if (opt.kind === 'create') {
                return (
                  <li key="create" {...common} aria-selected={false} className={cn(base, 'mt-1 border-t border-border pt-2.5')}>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg">
                      <UserPlus className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-accent">
                        {term ? <>Add “{term}” as a new customer</> : 'Add a new customer'}
                      </span>
                      <span className="block text-xs text-fg-subtle">Name and mobile, saved to this shop</span>
                    </span>
                  </li>
                );
              }

              const c = opt.customer;
              const isSelected = c.id === selectedId;
              return (
                <li key={c.id} {...common} aria-selected={isSelected} className={base}>
                  <span
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                      isSelected ? 'bg-primary text-primary-fg' : 'bg-primary-soft text-accent'
                    )}
                  >
                    {initialsOf(c.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-fg">
                      <Highlight text={c.name} term={term} />
                    </span>
                    <span className="block truncate text-xs tabular-nums text-fg-subtle">
                      {c.phone ? <Highlight text={c.phone} term={term} /> : 'No mobile'}
                      {c.gstin && (
                        <>
                          {' · GSTIN '}
                          <Highlight text={c.gstin} term={term} />
                        </>
                      )}
                    </span>
                  </span>
                  <DueBadge amount={Number(c.currentBalance)} />
                </li>
              );
            })}
          </ul>

          {term && !loading && customerCount === 0 && (
            <p className="border-t border-border px-3 py-2.5 text-xs text-fg-muted">
              No customer matches “{term}”. Check the spelling or mobile number, or add them as new.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
