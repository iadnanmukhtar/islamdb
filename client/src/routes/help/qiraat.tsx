import { For } from "solid-js";
import { helpGuides } from "../../../../shared/help-guides";
import { useReadingCatalog } from "../../features/quran/reading-catalog";
import { riwayat } from "../../../../shared/riwayat";
import { HelpPage } from "../../features/help/help-page";
import { Icon } from "../../shared/icon";
import "../../features/help/qiraat.css";

// Follow the comparison selector's order while keeping the Mushaf's reader names.
export default function QiraatGuide() {
  const catalog = useReadingCatalog();
  const readers = () => (catalog()?.regions ?? []).flatMap(region => region.teachers)
  .sort((a, b) => riwayat.findIndex(r => r[1] === a.readings[0].id)
    - riwayat.findIndex(r => r[1] === b.readings[0].id));

  return <HelpPage guide="qiraat" titleArabic="الْقِرَاءَاتُ" introduction={<>
    A <i>qirāʾah</i> is a way of reading the Quran. A <i>riwāyah</i> is a transmission of that reading.
    For example, Qālūn and Warsh both transmit the reading of Nāfiʿ.
  </>}>
    <div class="qiraat-guide">
      <section>
        <h2 class="ux-section-title">{helpGuides.riwayat.title} <span lang="ar" dir="rtl">فَرْشُ الْحُرُوفِ</span></h2>
        <p>Compare spelling, vowels, substitutions, additions and omissions. Select a word to open its ayah in the Mushaf.</p>
        <a href={helpGuides.riwayat.path}>Compare words with Ḥafṣ <Icon name="arrow-right" /></a>
      </section>
      <section>
        <h2 class="ux-section-title">The ten readings and their transmitters <span lang="ar" dir="rtl">أُصُولُ الْقِرَاءَاتِ</span></h2>
        <p>Recitation rules for each reading will follow here, including differences between its two transmissions.</p>
        <dl>
          <For each={readers()}>{reader =>
            <div>
              <dt>{reader.name}</dt>
              <dd>{reader.readings.map(r => r.name).join(" · ")}</dd>
            </div>
          }</For>
        </dl>
      </section>
    </div>
  </HelpPage>;
}
