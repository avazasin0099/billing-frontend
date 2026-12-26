import React from 'react';
import { cn } from '@/lib/utils';

export const Table: React.FC<React.TableHTMLAttributes<HTMLTableElement> & { containerClassName?: string }> = ({
  children,
  className,
  containerClassName,
  ...props
}) => (
  <div className={cn('h-full w-full overflow-auto overscroll-x-contain rounded-card border border-border bg-surface shadow-sm', containerClassName)}>
    <table className={cn('w-full text-left text-sm text-fg tabular-nums', className)} {...props}>
      {children}
    </table>
  </div>
);

export const Thead: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({ children, className, ...props }) => (
  <thead
    className={cn('sticky top-0 z-10 border-b border-border bg-surface-2 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle', className)}
    {...props}
  >
    {children}
  </thead>
);

export const Tbody: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({ children, className, ...props }) => (
  <tbody className={cn('divide-y divide-border', className)} {...props}>
    {children}
  </tbody>
);

export const Tr: React.FC<React.HTMLAttributes<HTMLTableRowElement>> = ({ children, className, ...props }) => (
  <tr className={cn('transition-colors duration-150 hover:bg-surface-2/70', className)} {...props}>
    {children}
  </tr>
);

type CellExtra = { /** Right-align numbers / money so columns line up. */ numeric?: boolean };

export const Th: React.FC<React.ThHTMLAttributes<HTMLTableCellElement> & CellExtra> = ({
  children,
  className,
  numeric,
  ...props
}) => (
  <th scope="col" className={cn('whitespace-nowrap px-3 py-3 font-semibold sm:px-4', numeric && 'text-right', className)} {...props}>
    {children}
  </th>
);

export const Td: React.FC<React.TdHTMLAttributes<HTMLTableCellElement> & CellExtra> = ({
  children,
  className,
  numeric,
  ...props
}) => (
  <td className={cn('px-3 py-3.5 text-fg-muted sm:px-4', numeric && 'whitespace-nowrap text-right tabular-nums', className)} {...props}>
    {children}
  </td>
);

/* ------------------------------------------------------------------ */
/*  Mobile card list — shown below `sm` in place of a wide table.      */
/*  Purely presentational: pages map the same rows / handlers.         */
/* ------------------------------------------------------------------ */

export const MobileList: React.FC<React.HTMLAttributes<HTMLUListElement>> = ({ children, className, ...props }) => (
  <ul className={cn('space-y-2.5 sm:hidden', className)} {...props}>
    {children}
  </ul>
);

export const MobileCard: React.FC<{
  /** Primary line, e.g. invoice number or item name. */
  title: React.ReactNode;
  /** Secondary line under the title. */
  subtitle?: React.ReactNode;
  /** Right side of the title row: amount or status badge. */
  aside?: React.ReactNode;
  /** Optional leading element (thumbnail / avatar). */
  leading?: React.ReactNode;
  /** Key/value pairs shown in a 2-column grid. */
  fields?: { label: React.ReactNode; value: React.ReactNode; className?: string }[];
  /** Buttons row at the bottom. */
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}> = ({ title, subtitle, aside, leading, fields, actions, className, children }) => (
  <li className={cn('rounded-card border border-border bg-surface p-4 text-sm tabular-nums shadow-sm', className)}>
    <div className="flex items-start gap-3">
      {leading}
      <div className="min-w-0 flex-1">
        <div className="break-words font-medium text-fg">{title}</div>
        {subtitle && <div className="mt-0.5 text-xs text-fg-subtle">{subtitle}</div>}
      </div>
      {aside && <div className="shrink-0 text-right">{aside}</div>}
    </div>
    {fields && fields.length > 0 && (
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-3">
        {fields.map((f, i) => (
          <div key={i} className={cn('min-w-0', f.className)}>
            <dt className="text-xs text-fg-subtle">{f.label}</dt>
            <dd className="mt-0.5 break-words text-fg-muted">{f.value}</dd>
          </div>
        ))}
      </dl>
    )}
    {children}
    {actions && <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">{actions}</div>}
  </li>
);
