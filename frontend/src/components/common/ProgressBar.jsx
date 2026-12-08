import clsx from 'clsx';

export default function ProgressBar({ value = 0, className = '' }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={clsx('relative h-2 w-full overflow-hidden rounded-full bg-muted', className)}>
      <div
        className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-primary via-primary to-secondary shadow-[0_0_12px_hsl(var(--primary)/0.45)] transition-all duration-700 ease-out"
        style={{ width: `${clamped}%` }}
      >
        <span className="absolute inset-0 animate-shimmer bg-[linear-gradient(90deg,transparent,hsl(0_0%_100%/0.35),transparent)] bg-[length:200%_100%]" />
      </div>
    </div>
  );
}
