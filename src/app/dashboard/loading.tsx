export default function DashboardLoading() {
  return (
    <div className="skeleton-delayed min-h-screen bg-[#0B1112] text-[#F1F5F4]">
      <header className="border-b border-white/10 bg-[#111B1C]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="h-6 w-28 animate-pulse rounded-md bg-white/10" />
          <div className="flex items-center gap-3">
            <div className="hidden h-4 w-32 animate-pulse rounded bg-white/10 sm:block" />
            <div className="h-9 w-24 animate-pulse rounded-lg bg-white/10" />
            <div className="h-9 w-24 animate-pulse rounded-lg bg-white/10" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-7 w-36 animate-pulse rounded-md bg-white/10" />
            <div className="h-4 w-72 animate-pulse rounded bg-white/10" />
          </div>
          <div className="h-10 w-36 animate-pulse rounded-lg bg-white/10" />
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="h-48 animate-pulse rounded-2xl border border-white/10 bg-[#111B1C] p-5" />
          <div className="h-48 animate-pulse rounded-2xl border border-white/10 bg-[#111B1C] p-5" />
          <div className="h-48 animate-pulse rounded-2xl border border-white/10 bg-[#111B1C] p-5" />
          <div className="h-48 animate-pulse rounded-2xl border border-white/10 bg-[#111B1C] p-5" />
        </div>
      </main>
    </div>
  );
}
