import { forwardRef } from 'react';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';

const Select = forwardRef(({
  label,
  error,
  helperText,
  options = [],
  placeholder = 'Select an option',
  className,
  containerClassName,
  ...props
}, ref) => {
  return (
    <div className={containerClassName}>
      {label && (
        <label className="mb-1.5 block text-sm font-semibold text-foreground">
          {label}
          {props.required && <span className="ml-1 text-destructive">*</span>}
        </label>
      )}
      <div
        className={clsx(
          'field-shell relative flex items-center rounded-xl border-2 bg-card/60 shadow-sm',
          error
            ? 'border-destructive/70'
            : 'border-border/80 hover:border-border focus-within:border-primary/70',
          props.disabled && 'cursor-not-allowed bg-muted/70 opacity-70'
        )}
      >
        <select
          ref={ref}
          className={clsx(
            'h-11 w-full appearance-none rounded-xl bg-transparent px-3.5 pr-10 text-sm text-foreground',
            'focus:outline-none sm:text-sm',
            props.disabled && 'cursor-not-allowed',
            className
          )}
          {...props}
        >
          <option value="" className="bg-card text-muted-foreground">{placeholder}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value} className="bg-card text-foreground">
              {option.label}
            </option>
          ))}
        </select>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        </div>
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-destructive">{error}</p>}
      {helperText && !error && <p className="mt-1.5 text-xs text-muted-foreground">{helperText}</p>}
    </div>
  );
});

Select.displayName = 'Select';

export default Select;
