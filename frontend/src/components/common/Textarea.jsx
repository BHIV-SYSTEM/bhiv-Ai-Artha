import { forwardRef } from 'react';
import clsx from 'clsx';

const Textarea = forwardRef(({
  label,
  error,
  helperText,
  className,
  containerClassName,
  rows = 4,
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
          'field-shell rounded-xl border-2 bg-card/60 shadow-sm',
          error
            ? 'border-destructive/70'
            : 'border-border/80 hover:border-border focus-within:border-primary/70',
          props.disabled && 'cursor-not-allowed bg-muted/70 opacity-70'
        )}
      >
        <textarea
          ref={ref}
          rows={rows}
          className={clsx(
            'block w-full resize-y rounded-xl bg-transparent px-3.5 py-3 text-sm text-foreground placeholder:text-muted-foreground/80',
            'focus:outline-none sm:text-sm',
            props.disabled && 'cursor-not-allowed',
            className
          )}
          {...props}
        />
      </div>
      {error && <p className="mt-1.5 text-xs font-medium text-destructive">{error}</p>}
      {helperText && !error && <p className="mt-1.5 text-xs text-muted-foreground">{helperText}</p>}
    </div>
  );
});

Textarea.displayName = 'Textarea';

export default Textarea;
