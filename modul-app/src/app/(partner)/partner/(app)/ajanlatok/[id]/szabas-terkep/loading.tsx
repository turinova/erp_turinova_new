export default function PartnerSzabasTerkepLoading() {
  return (
    <div className="flex min-h-screen flex-col bg-app">
      <div className="flex h-[52px] items-center border-b border-border bg-surface px-3">
        <div className="h-4 w-44 animate-pulse rounded bg-subtle" />
      </div>
      <div className="flex h-10 items-center gap-2 border-b border-border bg-surface px-3">
        <div className="h-8 w-24 animate-pulse rounded-md bg-subtle" />
        <div className="ml-auto h-8 w-28 animate-pulse rounded-md bg-subtle" />
      </div>
      <div className="min-h-0 flex-1 bg-subtle" aria-hidden />
      <p className="sr-only">Szabás térkép betöltése</p>
    </div>
  )
}
