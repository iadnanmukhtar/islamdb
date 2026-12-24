import { json } from "../../shared/data";

export function recitationPath(ref: string) {
  return "/reader/quran/recitations/" + ref.replace(":", "/");
}

// Keep only one ayah ahead. A failed preload gets another try when cued.
export function nquranQueue(id: number, refs: string[]) {
  let pending: { index: number; files: Promise<string[]> } | undefined;
  let warm: HTMLAudioElement | undefined;

  async function files(index: number): Promise<string[]> {
    const urls = await json(recitationPath(refs[index]) + "/" + id);
    if (!Array.isArray(urls) || !urls.length || urls.some(url => typeof url !== "string" || !url))
      throw Error("Missing NQuran recording");
    return urls;
  }

  function clear() {
    pending = undefined;
    if (warm) {
      warm.removeAttribute("src");
      warm.load();
      warm = undefined;
    }
  }

  function preload(index: number) {
    clear();
    if (!refs[index]) return;
    const request = pending = { index, files: files(index) };
    void request.files.then(urls => {
      if (pending !== request) return;
      warm = new Audio();
      warm.preload = "auto";
      warm.src = urls[0];
      warm.load();
    }).catch(() => {
      if (pending === request) clear();
    });
  }

  async function take(index: number) {
    if (pending?.index !== index) clear();
    const urls = await (pending?.files ?? files(index));
    const player = warm && !warm.error ? warm : new Audio();
    warm = undefined;
    pending = undefined;
    return { urls, player };
  }

  return { take, preload, clear };
}
