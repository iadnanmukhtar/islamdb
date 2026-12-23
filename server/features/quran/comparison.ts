import { load } from "cheerio";
import { riwayat, type Riwayah } from "../../../shared/riwayat.js";

// The player lists the standard transmissions. The Othmania viewer uses
// some of the same IDs for alternate routes or returns an empty image path.
const nquran: Record<Riwayah,string> = {
  "hafs": "hafs",
  "shubah": "shuba",
  "qalun": "qaloon",
  "warsh": "warsh",
  "bazzi": "albuzi",
  "qunbul": "qunbol",
  "duri-abu-amr": "aldori_abuamr",
  "susi": "alsosi",
  "hisham": "hesham_amer",
  "ibn-dhakwan": "ibnthakwan",
  "khalaf-hamzah": "khalaf_hamza",
  "khallad": "khallad",
  "abu-al-harith": "abo_alhareth",
  "duri-kisai": "aldori_kasaee",
  "ibn-wardan": "ibnwartan",
  "ibn-jammaz": "ibnjammaz",
  "ruways": "roways",
  "rawh": "rawh",
  "ishaq": "eshaq_khalaf",
  "idris": "edris_khalaf",
};
const origin = "https://www.nquran.com";

// Some editions omit the hidden input (e.g. Idrīs, page 590).
// Only an explicitly selected option can stand in for it.
function printedPage($: ReturnType<typeof load>) {
  const current = $("#currentpage").val();
  if (current !== undefined) return current;
  const selected = $("#pageno option[selected]");
  return selected.length === 1 ? selected.attr("value") : undefined;
}

export function scanStrips(html:string, reading:Riwayah, page:number) {
  const folder = nquran[reading];
  const $ = load(html);
  const strips = $("img.qimage").toArray();
  if (!folder || strips.length !== 3 || printedPage($) !== String(page))
    throw Error("Unmatched scan");
  return strips.map((img,index) => {
    const url = new URL($(img).attr("src") ?? "", origin);
    const token = url.searchParams.get("img") ?? "";
    const key = folder+"/quranpic2/"+String(page).padStart(3,"0")+".jpg:"+index;
    if (url.origin !== origin || url.pathname !== "/globals/loadimage.php" ||
        !Buffer.from(token,"base64").toString().startsWith('s:'+key.length+':"'+key+'";'))
      throw Error("Wrong edition or page");
    return origin+url.pathname+"?img="+encodeURIComponent(token);
  });
}

export async function comparisonScan(reading:typeof riwayat[number],page:number,surah:number,ayah:number) {
  const [id,slug] = reading;
  const url = new URL("/ar/quranplayer/", origin);
  async function request(sora:number,aya:number) {
    url.search = new URLSearchParams({rewayano:String(id),sorano:String(sora),ayano:String(aya)}).toString();
    const response = await fetch(url,{redirect:"error",signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw Error("Scan unavailable");
    return response.text();
  }
  let html = await request(surah,ayah);
  // Verse numbering varies by edition. If the anchor lands on a different
  // sheet, use the edition's own page picker once, then verify all strips.
  const $ = load(html);
  if (printedPage($) !== String(page)) {
    const option = $('#pageno option[value="'+page+'"]');
    const sora = Number(option.attr("data-minsora")), aya = Number(option.attr("data-minaya"));
    if (Number.isInteger(sora) && sora>=1 && sora<=114 && Number.isInteger(aya) && aya>=1 && aya<=286)
      html = await request(sora,aya);
  }
  return {source:"NQuran",images:scanStrips(html,slug,page)};
}
