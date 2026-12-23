import test from "node:test";
import { strict as assert } from "node:assert";
import { scanStrips, comparisonScan } from "../server/features/quran/comparison.js";
import { riwayat } from "../shared/riwayat.js";

function sample(folder = "edris_khalaf", page = 587, parts = [0,1,2]) {
  return '<input id="currentpage" value="'+page+'">'+parts.map(index=>{
    const path = folder+"/quranpic2/"+String(page).padStart(3,"0")+".jpg:"+index;
    const token = Buffer.from('s:'+path.length+':"'+path+'";').toString("base64");
    return '<img class="qimage" src="/globals/loadimage.php?img='+token+'">';
  }).join("");
}

test("NQuran strips must match the reading, printed page and order",()=>{
  assert.equal(scanStrips(sample(),"idris",587).length,3);
  assert.equal(scanStrips(sample("edris_khalaf",1),"idris",1).length,3);
  for (const html of [sample("eshaq_khalaf"),sample(""),sample(undefined,588),
    sample(undefined,587,[0,1]),sample(undefined,587,[0,2,1]),
    sample().replace('/globals','https://invalid.example/globals')])
    assert.throws(()=>scanStrips(html,"idris",587));
});

test("The player supplies Qunbul images with a verified page and edition",async t=>{
  const reading = riwayat.find(r=>r[1]==="qunbul")!;
  t.mock.method(globalThis,"fetch",async (url:URL)=>{
    assert.equal(url.pathname,"/ar/quranplayer/");
    assert.equal(url.search,"?rewayano=28&sorano=82&ayano=1");
    return new Response(sample("qunbol"));
  });
  const image = await comparisonScan(reading,587,82,1);
  assert.equal(image.images.length,3);
  assert.equal(image.source,"NQuran");
  await assert.rejects(comparisonScan(reading,588,82,1));
});

test("Use the edition page picker if its verse count puts the anchor on another page",async t=>{
  const reading = riwayat.find(r=>r[1]==="qunbul")!;
  const requests:string[]=[];
  t.mock.method(globalThis,"fetch",async (url:URL)=>{
    requests.push(url.search);
    return new Response(requests.length===1 ? sample("qunbol",128)+
      '<select id="pageno"><option value="129" data-minsora="6" data-minaya="10">129</option></select>'
      : sample("qunbol",129));
  });
  const image = await comparisonScan(reading,129,6,9);
  assert.equal(image.images.length,3);
  assert.deepEqual(requests,["?rewayano=28&sorano=6&ayano=9","?rewayano=28&sorano=6&ayano=10"]);
});

test("Use an explicit page selection when the player omits currentpage", () => {
  const strips = sample("edris_khalaf",590).replace(/<input[^>]*>/, "");
  const picker = '<select id="pageno"><option selected value="590">590</option></select>';
  assert.equal(scanStrips(picker + strips, "idris", 590).length, 3);
  assert.throws(() => scanStrips(picker.replace("selected", "") + strips, "idris", 590));
  assert.throws(() => scanStrips(picker + strips, "ishaq", 590));
  assert.throws(() => scanStrips(picker + sample(), "idris", 590));
});
