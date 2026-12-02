/** One page of a list (backend PageResponse): every paged endpoint answers in this shape. */
export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}
