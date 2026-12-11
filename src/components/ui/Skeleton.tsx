export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`cc-skeleton ${className}`} aria-hidden="true" />;
}

export function CircleCardSkeleton() {
  return (
    <div
      className="rounded-[var(--cc-radius-lg)] border border-[var(--cc-border)] bg-[var(--cc-surface)] p-4 space-y-3"
      aria-busy="true"
      aria-label="Loading circle"
    >
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <Skeleton className="h-3.5 w-48" />
      <Skeleton className="h-3 w-full rounded-full" />
      <div className="flex items-center justify-between pt-1">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-11 w-28 rounded-[var(--cc-radius-md)]" />
      </div>
    </div>
  );
}

