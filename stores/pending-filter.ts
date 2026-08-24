type PendingFilter = { categoryId: number; period: string } | null;

let pending: PendingFilter = null;

export function setPendingFilter(f: PendingFilter) {
  pending = f;
}

export function consumePendingFilter(): PendingFilter {
  const f = pending;
  pending = null;
  return f;
}
