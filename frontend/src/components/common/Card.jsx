import clsx from 'clsx';

const Card = ({
  children,
  className,
  padding = true,
  variant = 'default',
  interactive = false,
  glow = false,
  ...props
}) => {
  const variants = {
    default: 'surface',
    glass: 'surface surface--glass',
    elevated: 'surface shadow-lift',
    gradient: 'surface surface--gradient',
    interactive: 'surface surface--hover surface--edge',
    glow: 'surface surface--glow',
    flat: 'surface surface--flat',
  };

  const isInteractive = interactive || variant === 'interactive';

  return (
    <div
      className={clsx(
        variants[variant] || variants.default,
        isInteractive && 'surface--hover surface--edge cursor-pointer',
        glow && 'surface--glow',
        'transition-all duration-300',
        padding && 'p-5 sm:p-6',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

const CardHeader = ({ children, className, ...props }) => {
  return (
    <div
      className={clsx('flex items-start justify-between gap-3 border-b border-border/40 px-5 py-4 sm:px-6', className)}
      {...props}
    >
      {children}
    </div>
  );
};

const CardTitle = ({ children, className, ...props }) => {
  return (
    <h3
      className={clsx('font-display text-base font-semibold tracking-tight text-foreground', className)}
      {...props}
    >
      {children}
    </h3>
  );
};

const CardDescription = ({ children, className, ...props }) => {
  return (
    <p
      className={clsx('mt-1 text-sm text-muted-foreground', className)}
      {...props}
    >
      {children}
    </p>
  );
};

const CardContent = ({ children, className, ...props }) => {
  return (
    <div className={clsx('px-5 py-4 sm:px-6', className)} {...props}>
      {children}
    </div>
  );
};

const CardFooter = ({ children, className, ...props }) => {
  return (
    <div
      className={clsx('rounded-b-2xl border-t border-border/40 bg-muted/30 px-5 py-4 sm:px-6', className)}
      {...props}
    >
      {children}
    </div>
  );
};

Card.Header = CardHeader;
Card.Title = CardTitle;
Card.Description = CardDescription;
Card.Content = CardContent;
Card.Footer = CardFooter;

export default Card;
