export default function WeeklyLoading() {
  return (
    <div className="flex min-h-svh flex-col bg-background px-4 pt-16">
      <div className="mb-4 h-5 w-20 animate-pulse rounded bg-card" />
      <div className="mb-6 flex justify-between">
        <div className="size-11 animate-pulse rounded-full bg-card" />
        <div className="h-5 w-32 animate-pulse rounded bg-card" />
        <div className="size-11 animate-pulse rounded-full bg-card" />
      </div>
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 animate-pulse rounded bg-card" />
        ))}
      </div>
    </div>
  )
}
