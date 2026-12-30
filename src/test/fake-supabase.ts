/**
 * Records what a route asks of the Supabase client and answers from a queue, so
 * route tests can assert on writes without a database. RLS itself is covered in
 * `src/test/db`.
 */
export interface FakeResult {
  data?: unknown
  error?: { message: string; code?: string } | null
}

export interface RecordedQuery {
  target: string
  calls: [string, ...unknown[]][]
}

export function createFakeSupabase(results: FakeResult[] = []) {
  const queries: RecordedQuery[] = []

  function start(target: string, first: [string, ...unknown[]][] = []) {
    const query: RecordedQuery = { target, calls: [...first] }
    queries.push(query)
    const builder: object = new Proxy(
      {},
      {
        get(_, property: string) {
          if (property === 'then') {
            const { data = null, error = null } = results.shift() ?? {}
            return (resolve: (value: unknown) => void) => resolve({ data, error })
          }
          return (...args: unknown[]) => {
            query.calls.push([property, ...args])
            return builder
          }
        },
      },
    )
    return builder
  }

  return {
    queries,
    client: {
      from: (table: string) => start(table),
      rpc: (fn: string, args: unknown) => start(fn, [['rpc', args]]),
    },
    /** Arguments of the first call to `method` across all queries. */
    argsOf(method: string) {
      return queries.flatMap((q) => q.calls).find(([name]) => name === method)?.slice(1)
    },
  }
}
