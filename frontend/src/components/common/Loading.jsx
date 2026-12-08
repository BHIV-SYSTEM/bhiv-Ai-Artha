import clsx from 'clsx';

const Loading = ({ size = 'md', className }) => {
  const sizes = {
    sm: 'h-4 w-4 border-[2px]',
    md: 'h-9 w-9 border-[2.5px]',
    lg: 'h-14 w-14 border-[3px]',
    xl: 'h-20 w-20 border-4',
  };

  return (
    <div className={clsx('flex items-center justify-center', className)} role="status" aria-label="Loading">
      <div className="relative">
        <div className={clsx('absolute inset-0 rounded-full bg-primary/20 blur-xl', sizes[size])} />
        <div
          className={clsx(
            'relative animate-spin rounded-full border-primary/20 border-t-primary',
            sizes[size]
          )}
        />
      </div>
    </div>
  );
};

const LoadingPage = () => {
  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center gap-5">
      <div className="relative flex h-24 w-24 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-primary/10" />
        <span className="absolute inset-3 rounded-full border border-primary/20" />
        <Loading size="lg" />
      </div>
      <div className="text-center">
        <p className="text-sm font-semibold text-foreground">Balancing the ledger…</p>
        <p className="mt-1 text-xs text-muted-foreground">Fetching your latest financial data</p>
      </div>
    </div>
  );
};

const LoadingOverlay = ({ message = 'Loading...' }) => {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-background/70 backdrop-blur-md">
      <div className="surface surface--glass flex flex-col items-center gap-4 rounded-2xl p-8 shadow-2xl">
        <Loading size="lg" />
        <p className="text-sm font-medium text-muted-foreground">{message}</p>
      </div>
    </div>
  );
};

const Skeleton = ({ className, ...props }) => {
  return (
    <div
      className={clsx(
        'relative overflow-hidden rounded-lg bg-muted/70',
        'before:absolute before:inset-0 before:-translate-x-full before:animate-[shimmer_2s_infinite] before:bg-gradient-to-r before:from-transparent before:via-foreground/10 before:to-transparent',
        className
      )}
      {...props}
    />
  );
};

Loading.Page = LoadingPage;
Loading.Overlay = LoadingOverlay;
Loading.Skeleton = Skeleton;

export default Loading;
