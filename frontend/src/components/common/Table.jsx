import clsx from 'clsx';
import { ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react';

const Table = ({ children, className, ...props }) => {
  return (
    <div className="table-container overflow-x-auto rounded-xl border border-border/50 bg-card/40 backdrop-blur-sm">
      <table className={clsx('min-w-full divide-y divide-border/60', className)} {...props}>
        {children}
      </table>
    </div>
  );
};

const TableHeader = ({ children, className, ...props }) => {
  return (
    <thead className={clsx('sticky top-0 z-[1] bg-muted/60 backdrop-blur-xl', className)} {...props}>
      {children}
    </thead>
  );
};

const TableBody = ({ children, className, ...props }) => {
  return (
    <tbody className={clsx('divide-y divide-border/50 bg-transparent', className)} {...props}>
      {children}
    </tbody>
  );
};

const TableRow = ({ children, className, onClick, ...props }) => {
  return (
    <tr
      className={clsx(
        'group transition-colors duration-200 hover:bg-primary/[0.045]',
        onClick && 'cursor-pointer',
        className
      )}
      onClick={onClick}
      {...props}
    >
      {children}
    </tr>
  );
};

const TableHead = ({
  children,
  className,
  sortable = false,
  sortDirection,
  onSort,
  ...props
}) => {
  return (
    <th
      className={clsx(
        'px-5 py-3 text-left text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground',
        sortable && 'cursor-pointer select-none transition-colors hover:text-foreground',
        className
      )}
      onClick={sortable ? onSort : undefined}
      {...props}
    >
      <div className="flex items-center gap-1">
        {children}
        {sortable && (
          <span className="text-muted-foreground/70">
            {sortDirection === 'asc' ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : sortDirection === 'desc' ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronsUpDown className="h-3.5 w-3.5" />
            )}
          </span>
        )}
      </div>
    </th>
  );
};

const TableCell = ({ children, className, ...props }) => {
  return (
    <td
      className={clsx('whitespace-nowrap px-5 py-3.5 text-sm text-foreground', className)}
      {...props}
    >
      {children}
    </td>
  );
};

Table.Header = TableHeader;
Table.Body = TableBody;
Table.Row = TableRow;
Table.Head = TableHead;
Table.Cell = TableCell;

export default Table;
