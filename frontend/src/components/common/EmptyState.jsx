import { FileQuestion, Plus } from 'lucide-react';
import Button from './Button';

const EmptyState = ({
  icon: Icon = FileQuestion,
  title = 'No data found',
  description = 'Get started by creating your first item.',
  actionLabel,
  onAction,
}) => {
  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden px-4 py-14 text-center">
      <div className="pointer-events-none absolute inset-0 bg-mesh opacity-40" aria-hidden="true" />
      <div className="relative mb-5 flex h-20 w-20 items-center justify-center">
        <span className="absolute inset-0 rounded-full border border-dashed border-primary/25 animate-[rotate-slow_28s_linear_infinite]" />
        <span className="absolute inset-2 rounded-full bg-primary/10" />
        <span className="icon-tile relative h-14 w-14 rounded-2xl shadow-lg shadow-primary/10">
          <Icon className="h-6 w-6" />
        </span>
      </div>
      <h3 className="relative font-display text-lg font-semibold text-foreground">{title}</h3>
      <p className="relative mb-6 mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      {actionLabel && onAction && (
        <Button onClick={onAction} icon={Plus} className="relative">
          {actionLabel}
        </Button>
      )}
    </div>
  );
};

export default EmptyState;
