export function PageSkeleton() {
  return (
    <main className="mx-auto w-full max-w-[1240px] px-5 pb-24 pt-8 sm:px-8 lg:pt-12" aria-busy="true" aria-label="Loading">
      <div className="mb-10 border-b border-rule pb-8">
        <div className="mb-4 h-3 w-28 animate-pulse rounded bg-sunk" />
        <div className="h-10 w-2/3 max-w-xl animate-pulse rounded-lg bg-sunk" />
        <div className="mt-4 h-4 w-1/2 max-w-md animate-pulse rounded bg-sunk" />
      </div>
      <div className="grid grid-cols-2 gap-8 sm:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i}>
            <div className="mb-3 h-3 w-20 animate-pulse rounded bg-sunk" />
            <div className="h-7 w-24 animate-pulse rounded bg-sunk" />
          </div>
        ))}
      </div>
      <div className="mt-14 space-y-3">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-sunk/70" />)}
      </div>
    </main>
  );
}
