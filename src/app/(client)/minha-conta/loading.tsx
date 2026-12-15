export default function MinhaContaLoading() {
  return (
    <div className="animate-pulse space-y-5" aria-busy="true" aria-label="Carregando sua conta">
      <div className="space-y-2">
        <div className="h-3 w-20 rounded bg-ink-800" />
        <div className="h-7 w-44 rounded bg-ink-800" />
        <div className="h-3 w-52 rounded bg-ink-800" />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-32 rounded-[var(--radius-card)] border border-ink-700 bg-ink-900"
          />
        ))}
      </div>
    </div>
  );
}
