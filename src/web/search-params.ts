/** The view as a URL: reading it from a query string, and writing it back as a link. */
import { defaultView, parseView, type ViewOptions } from '../domain/view.js'

/** Next gives an array for a repeated key (?q=a&q=b). The first value counts, as in Hono. */
export const viewFromSearchParams = (
  params: Record<string, string | string[] | undefined>
): ViewOptions =>
  parseView(
    Object.fromEntries(
      Object.entries(params).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value,
      ])
    )
  )

/** The page URL for `view`, leaving out values that are already the default. */
export const viewHref = (view: ViewOptions): string => {
  const params = new URLSearchParams()
  if (view.show !== defaultView.show) params.set('show', view.show)
  if (view.sort !== defaultView.sort) params.set('sort', view.sort)
  if (view.q !== defaultView.q) params.set('q', view.q)
  const query = params.toString()
  return query ? `/?${query}` : '/'
}
