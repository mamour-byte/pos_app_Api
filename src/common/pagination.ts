export type PaginationOptions = {
  page?: number;
  limit?: number;
  defaultLimit?: number;
  maxLimit?: number;
};

export function normalizePagination(options: PaginationOptions = {}) {
  const defaultLimit = options.defaultLimit ?? 20;
  const maxLimit = options.maxLimit ?? 100;
  const parsedPage = Number(options.page);
  const parsedLimit = Number(options.limit);

  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : 1;
  const requestedLimit =
    Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : defaultLimit;
  const limit = Math.min(requestedLimit, maxLimit);
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}
