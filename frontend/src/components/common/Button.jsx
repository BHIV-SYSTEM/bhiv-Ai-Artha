import clsx from 'clsx';
import { Loader2 } from 'lucide-react';

const Button = ({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon: Icon,
  iconPosition = 'left',
  className,
  ...props
}) => {
  const variants = {
    primary:
      'bg-gradient-to-br from-primary via-primary to-primary/80 text-primary-foreground shadow-lg shadow-primary/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/40 focus:ring-primary',
    secondary:
      'border border-border/70 bg-card/70 text-foreground backdrop-blur-xl hover:-translate-y-0.5 hover:border-primary/30 hover:bg-card hover:shadow-lg hover:shadow-primary/10 focus:ring-primary',
    danger:
      'bg-gradient-to-br from-destructive to-destructive/80 text-destructive-foreground shadow-lg shadow-destructive/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-destructive/35 focus:ring-destructive',
    success:
      'bg-gradient-to-br from-success to-success/80 text-success-foreground shadow-lg shadow-success/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-success/35 focus:ring-success',
    warning:
      'bg-gradient-to-br from-warning to-warning/80 text-warning-foreground shadow-lg shadow-warning/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-warning/35 focus:ring-warning',
    outline:
      'border-2 border-border bg-transparent text-foreground hover:border-primary/50 hover:bg-primary/5 hover:text-primary focus:ring-primary',
    ghost:
      'bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground focus:ring-border',
    soft:
      'bg-primary/10 text-primary border border-primary/20 hover:bg-primary/15 hover:border-primary/35 focus:ring-primary',
    glass:
      'border border-border/50 bg-card/50 text-foreground backdrop-blur-xl hover:bg-card/80 hover:shadow-lg hover:shadow-primary/10 focus:ring-primary',
    link:
      'bg-transparent text-primary underline-offset-4 hover:underline hover:text-primary/80 focus:ring-primary',
  };

  const sizes = {
    sm: 'h-8 gap-1.5 px-3 text-xs rounded-lg',
    md: 'h-10 gap-2 px-4 text-sm rounded-xl',
    lg: 'h-12 gap-2.5 px-6 text-base rounded-xl',
    icon: 'h-10 w-10 p-0 rounded-xl',
  };

  return (
    <button
      disabled={disabled || loading}
      className={clsx(
        'pressable btn-shine inline-flex select-none items-center justify-center whitespace-nowrap font-semibold',
        'transition-all duration-300 ease-out',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        'disabled:pointer-events-none disabled:opacity-50',
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        className
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : Icon && iconPosition === 'left' ? (
        <Icon className={clsx(size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4', 'transition-transform duration-300 group-hover:scale-110')} />
      ) : null}
      {children}
      {!loading && Icon && iconPosition === 'right' && (
        <Icon className={clsx(size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4')} />
      )}
    </button>
  );
};

export default Button;
