export default function SessionDetailLoading() {
  return (
    <div className="skeleton-delayed min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="h-6 w-36 animate-pulse rounded-md bg-slate-200" />
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-28 animate-pulse rounded-full bg-slate-200" />
            <div className="h-8 w-20 animate-pulse rounded-lg bg-slate-200" />
            <div className="h-8 w-28 animate-pulse rounded-lg bg-slate-200" />
            <div className="h-8 w-28 animate-pulse rounded-lg bg-slate-200" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="h-5 w-16 animate-pulse rounded-md bg-slate-200" />
            <div className="h-5 w-24 animate-pulse rounded-full bg-slate-200" />
          </div>
          <div className="mt-3 h-7 w-64 animate-pulse rounded-md bg-slate-200" />
          <div className="mt-2 h-4 w-96 max-w-full animate-pulse rounded bg-slate-200" />
        </section>

        <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" />
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" />
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" />
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="h-9 w-64 animate-pulse rounded-lg bg-slate-200" />
            <div className="h-9 w-48 animate-pulse rounded-lg bg-slate-200" />
          </div>
          <div className="mt-6 space-y-3">
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          </div>
        </section>
      </main>
    </div>
  );
}
