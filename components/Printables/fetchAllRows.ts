// Supabase returns at most 1000 rows per request, so page through with .range().
// The query must have a unique, stable order (e.g. ending in .order('id')).
const PAGE = 1000

export async function fetchAllRows<T>(
  page: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<{ data: T[] | null; error: unknown }> {
  const all: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) return { data: null, error }
    if (!data) break
    all.push(...data)
    if (data.length < PAGE) break
  }
  return { data: all, error: null }
}
