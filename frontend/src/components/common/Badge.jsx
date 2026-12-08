import clsx from 'clsx';

const DOT_COLOR = {
  default: 'bg-muted-foreground',
  primary: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-destructive',
  info: 'bg-info',
  purple: 'bg-secondary',
  accent: 'bg-accent',
};

const Badge = ({
  children,
  variant = 'default',
  size = 'md',
  dot = false,
  pulse = false,
  className,
  ...props
}) => {
  const variants = {
    default: 'border-border/60 bg-muted/60 text-muted-foreground',
    primary: 'border-primary/25 bg-primary/10 text-primary',
    success: 'border-success/25 bg-success/10 text-success',
    warning: 'border-warning/25 bg-warning/10 text-warning',
    danger: 'border-destructive/25 bg-destructive/10 text-destructive',
    info: 'border-info/25 bg-info/10 text-info',
    purple: 'border-secondary/25 bg-secondary/10 text-secondary',
    accent: 'border-accent/25 bg-accent/10 text-accent',
    gray: 'border-border/60 bg-muted/60 text-muted-foreground',
    blue: 'border-info/25 bg-info/10 text-info',
    cyan: 'border-primary/25 bg-primary/10 text-primary',
    indigo: 'border-secondary/25 bg-secondary/10 text-secondary',
    green: 'border-success/25 bg-success/10 text-success',
    red: 'border-destructive/25 bg-destructive/10 text-destructive',
    yellow: 'border-warning/25 bg-warning/10 text-warning',
    orange: 'border-warning/25 bg-warning/10 text-warning',
    secondary: 'border-secondary/25 bg-secondary/10 text-secondary',
    outline: 'border-border bg-transparent text-foreground',
  };

  const sizes = {
    sm: 'h-5 gap-1 px-1.5 text-[10px]',
    md: 'h-6 gap-1.5 px-2.5 text-xs',
    lg: 'h-7 gap-1.5 px-3 text-sm',
  };

  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full border font-semibold capitalize tracking-wide backdrop-blur-sm',
        variants[variant] || variants.default,
        sizes[size] || sizes.md,
        className
      )}
      {...props}
    >
      {dot && (
        <span className="relative flex h-1.5 w-1.5 flex-none">
          {pulse && (
            <span
              className={clsx('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', DOT_COLOR[variant] || DOT_COLOR.default)}
            />
          )}
          <span className={clsx('relative inline-flex h-1.5 w-1.5 rounded-full', DOT_COLOR[variant] || DOT_COLOR.default)} />
        </span>
      )}
      {children}
    </span>
  );
};

export default Badge;
