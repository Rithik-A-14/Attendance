export default function SessionDetailLoading() {
  return (
    <div className="skeleton-delayed min-h-screen bg-[#0B1112] text-[#F1F5F4]">
      <header className="border-b border-white/10 bg-[#111B1C]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="h-6 w-36 animate-pulse rounded-md bg-white/10" />
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-28 animate-pulse rounded-full bg-white/10" />
            <div className="h-9 w-20 animate-pulse rounded-lg bg-white/10" />
            <div className="h-9 w-28 animate-pulse rounded-lg bg-white/10" />
            <div className="h-9 w-28 animate-pulse rounded-lg bg-white/10" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <section className="rounded-2xl border border-white/10 bg-[#111B1C] p-6">
          <div className="flex items-center gap-2.5">
            <div className="h-5 w-16 animate-pulse rounded-md bg-white/10" />
            <div className="h-5 w-24 animate-pulse rounded-full bg-white/10" />
          </div>
          <div className="mt-3 h-7 w-64 animate-pulse rounded-md bg-white/10" />
          <div className="mt-2 h-4 w-96 max-w-full animate-pulse rounded bg-white/10" />
        </section>

        <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-[#111B1C] p-4" />
          <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-[#111B1C] p-4" />
          <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-[#111B1C] p-4" />
          <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-[#111B1C] p-4" />
        </section>

        <section className="rounded-2xl border border-white/10 bg-[#111B1C] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="h-9 w-64 animate-pulse rounded-lg bg-white/10" />
            <div className="h-9 w-48 animate-pulse rounded-lg bg-white/10" />
          </div>
          <div className="mt-6 space-y-3">
            <div className="h-12 animate-pulse rounded-xl bg-white/5" />
            <div className="h-12 animate-pulse rounded-xl bg-white/5" />
            <div className="h-12 animate-pulse rounded-xl bg-white/5" />
            <div className="h-12 animate-pulse rounded-xl bg-white/5" />
          </div>
        </section>
      </main>
    </div>
  );
}
