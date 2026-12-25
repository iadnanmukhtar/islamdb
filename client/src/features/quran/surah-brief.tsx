import { Show } from "solid-js";
import { useReadingCatalog } from "./reading-catalog";

export function SurahBrief(props: { surah: number }) {
  const catalog = useReadingCatalog();
  return <Show when={catalog()?.surahs?.[props.surah]}>{info =>
    <dl class="surah-brief" aria-label="Surah overview" lang="en" dir="ltr">
      <div><dt>Revelation</dt><dd>{info().type === "مكية" ? "Makki" : "Madani"}</dd></div>
      <div><dt>Ayahs</dt><dd>{info().ayahs}</dd></div>
      <div><dt>Words</dt><dd>{info().words.toLocaleString("en-US")}</dd></div>
      <div><dt>Revelation order</dt><dd>{info().order}</dd></div>
    </dl>
  }</Show>;
}
