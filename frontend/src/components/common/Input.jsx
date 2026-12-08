import { forwardRef } from 'react';
import clsx from 'clsx';

const Input = forwardRef(({
  label,
  error,
  helperText,
  icon: Icon,
  iconPosition = 'left',
  className,
  containerClassName,
  ...props
}, ref) => {
  return (
    <div className={containerClassName}>
      {label && (
        <label className="mb-1.5 flex items-center justify-between text-sm font-semibold text-foreground">
          <span>
            {label}
            {props.required && <span className="ml-1 text-destructive">*</span>}
          </span>
        </label>
      )}
      <div
        className={clsx(
          'field-shell relative flex items-center rounded-xl border-2 bg-card/60 shadow-sm',
          error
            ? 'border-destructive/70 focus-within:border-destructive'
            : 'border-border/80 hover:border-border focus-within:border-primary/70',
          props.disabled && 'cursor-not-allowed bg-muted/70 opacity-70'
        )}
      >
        {Icon && iconPosition === 'left' && (
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5">
            <Icon className="h-[18px] w-[18px] text-muted-foreground" />
          </div>
        )}
        <input
          ref={ref}
          className={clsx(
            'h-11 w-full rounded-xl bg-transparent px-3.5 text-sm text-foreground placeholder:text-muted-foreground/80',
            'focus:outline-none sm:text-sm',
            Icon && iconPosition === 'left' && 'pl-10',
            Icon && iconPosition === 'right' && 'pr-10',
            props.disabled && 'cursor-not-allowed',
            className
          )}
          {...props}
        />
        {Icon && iconPosition === 'right' && (
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5">
            <Icon className="h-[18px] w-[18px] text-muted-foreground" />
          </div>
        )}
      </div>
      {error && (
        <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-destructive">{error}</p>
      )}
      {helperText && !error && (
        <p className="mt-1.5 text-xs text-muted-foreground">{helperText}</p>
      )}
    </div>
  );
});

Input.displayName = 'Input';

export default Input;
