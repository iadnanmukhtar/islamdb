import { useParams } from "@solidjs/router";
import { Show } from "solid-js";
import { EpubReader } from "../../features/reader/epub-reader";

export default function BookReaderRoute() {
  const params = useParams();
  return <Show when={params.alias} keyed>{alias => <EpubReader alias={alias}/>}</Show>;
}
