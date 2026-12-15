export default function AdminLoading() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Carregando administração">
      <div className="space-y-2">
        <div className="h-3 w-24 rounded bg-ink-800" />
        <div className="h-7 w-56 rounded bg-ink-800" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-28 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900"
          />
        ))}
      </div>

      <div className="h-80 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900" />
    </div>
  );
}
