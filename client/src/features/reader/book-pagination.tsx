import {
  createContext,
  createEffect,
  createSignal,
  onCleanup,
  useContext,
  type ParentProps,
} from "solid-js";
import type { TextSize } from "./text-size";

type Pagination = {
  chapterReader?: boolean;
  textSize?: TextSize;
  mushafLocation?: {page:number;reference:string;search:string};
  studyLocation?: { url:string; reference:string };
  tafsirLocation?: { url:string; reference:string };
  previous?: string;
  next?: string;
  navigate?: (destination: string) => void;
  previousTitle?: string;
  nextTitle?: string;
};
const BookPagination = createContext<ReturnType<typeof createPagination>>();
function createPagination() {
  const [page, setPage] = createSignal<Pagination>();
  return { page, setPage };
}
export function BookPaginationProvider(p: ParentProps) {
  return (
    <BookPagination.Provider value={createPagination()}>
      {p.children}
    </BookPagination.Provider>
  );
}
export function useBookPagination() {
  return useContext(BookPagination);
}

export function publishBookPagination(read: () => Pagination) {
  const context = useBookPagination();
  createEffect(() => {
    const page = read();
    context?.setPage(page);
    onCleanup(() => {
      if (context?.page() === page) context.setPage(undefined);
    });
  });
}
