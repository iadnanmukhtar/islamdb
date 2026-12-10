import { useParams } from "@solidjs/router";
import { createResource, Show } from "solid-js";
import { EpubReader } from "../../features/reader/epub-reader";

import { json } from "../../shared/data";
import { NotFound } from "../../shared/not-found";

export default function BookReaderRoute() {
  const params = useParams();
  const [available] = createResource(() => params.alias, async alias => {
    try { await json("/books/" + encodeURIComponent(alias) + "/formats"); }
    catch (error) { if ((error as {status?: number}).status === 404) return { missing: true, alias }; }
    return { missing: false, alias };
  });
  return <Show when={available()} keyed>{book => book.missing ? <NotFound/> : <EpubReader alias={book.alias}/>}</Show>;
}
