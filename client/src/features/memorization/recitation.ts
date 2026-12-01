import { createSignal, onCleanup } from "solid-js";
import { auth, type Row } from "../../shared/data";
import { promptGoogleSignIn } from "../account/google-sign-in";

function normalize(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed]/g, "")
    .replace(/[ٱأإآ]/g, "ا")
    .replace(/ؤ/g, "و")
    .replace(/[ئىي]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ء/g, "")
    .replace(/[^\u0621-\u063a\u0641-\u064a\s]/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// The reciter may begin or end anywhere on the printed page.
function align(words: Row[], transcript: string) {
  const spoken = normalize(transcript).split(" ").filter(Boolean);
  const expected = words.map((w) => {
    const text = w.source_text || w.text || "";
    // A small alif in the Mushaf can be written as a full alif in a transcript.
    return [normalize(text), normalize(text.replace(/ٰ/g, "ا"))];
  });
  const costs = Array.from({ length: expected.length + 1 }, () =>
    new Array<number>(spoken.length + 1).fill(0),
  );
  for (let j = 0; j <= spoken.length; j++) costs[0][j] = j;
  for (let i = 1; i <= expected.length; i++)
    for (let j = 1; j <= spoken.length; j++)
      costs[i][j] = Math.min(
        costs[i - 1][j - 1] + Number(!expected[i - 1].includes(spoken[j - 1])),
        costs[i - 1][j] + 1,
        costs[i][j - 1] + 1,
      );
  let j = spoken.length,
    i = costs.reduce(
      (best, row, index) => (row[j] < costs[best][j] ? index : best),
      0,
    );
  const marks = new Map<number, string>();
  let matched = 0,
    extra = 0;
  while (j > 0) {
    const same = !!expected[i - 1]?.includes(spoken[j - 1]);
    if (i > 0 && costs[i][j] === costs[i - 1][j - 1] + Number(!same)) {
      marks.set(
        Number(words[i - 1].global_word_id),
        same ? "correct" : "different",
      );
      if (same) matched++;
      i--;
      j--;
    } else if (i > 0 && costs[i][j] === costs[i - 1][j] + 1) {
      marks.set(Number(words[--i].global_word_id), "missed");
    } else {
      extra++;
      j--;
    }
  }
  return { marks, matched, extra };
}

export function createRecitation(
  page: number,
  words: () => Row[],
  reveal: (items: Row[]) => void,
) {
  const [marks, setMarks] = createSignal(new Map<number, string>()),
    [message, setMessage] = createSignal("");
  const [recording, setRecording] = createSignal(false),
    [starting, setStarting] = createSignal(false);
  let stream: MediaStream | undefined,
    recorder: MediaRecorder | undefined,
    context: AudioContext | undefined;
  let frame = 0,
    timer = 0,
    disposed = false,
    hadSpeech = false,
    queue = Promise.resolve();
  const abort = new AbortController();
  function stop() {
    setRecording(false);
    clearTimeout(timer);
    if (frame) cancelAnimationFrame(frame);
    if (recorder?.state === "recording") recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
    stream = undefined;
    void context?.close().catch(() => {});
    context = undefined;
  }
  onCleanup(() => {
    disposed = true;
    stop();
    abort.abort();
  });
  async function submit(blob: Blob) {
    if (disposed || !auth()) return;
    const res = await fetch(
      "/quran/api/memorization/pages/" + page + "/transcribe",
      {
        method: "POST",
        signal: abort.signal,
        headers: {
          Authorization: "Bearer " + auth()!.token,
          "Content-Type": blob.type,
        },
        body: blob,
      },
    );
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Unable to check recitation.");
    const result = align(words(), data.text || "");
    if (!result.matched) {
      setMessage("Could not locate the recitation on this page.");
      return;
    }
    setMarks((previous) => new Map([...previous, ...result.marks]));
    reveal(words().filter((w) => result.marks.has(Number(w.global_word_id))));
    setMessage(
      result.matched +
        " words matched · " +
        (result.marks.size - result.matched) +
        " missed or different · " +
        result.extra +
        " extra",
    );
  }
  function segment() {
    if (!stream || !recording()) return;
    const type = [
      "audio/webm;codecs=opus",
      "audio/ogg;codecs=opus",
      "audio/mp4",
    ].find((t) => MediaRecorder.isTypeSupported(t));
    const current = new MediaRecorder(
      stream,
      type ? { mimeType: type } : undefined,
    );
    const chunks: Blob[] = [];
    recorder = current;
    hadSpeech = !context;
    current.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    current.onstop = () => {
      if (disposed || recorder !== current) return;
      clearTimeout(timer);
      if (hadSpeech && chunks.length)
        queue = queue
          .then(() => submit(new Blob(chunks, { type: current.mimeType })))
          .catch((e) => setMessage(e.message));
      if (recording()) segment();
    };
    current.start(500);
    timer = window.setTimeout(() => {
      if (current.state === "recording") current.stop();
    }, 12000);
  }
  async function toggle() {
    if (recording()) {
      stop();
      return;
    }
    if (starting()) return;
    setStarting(true);
    try {
      if (!auth()) {
        await promptGoogleSignIn();
        throw Error("Sign in to check recitation.");
      }
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw Error("Recording is unavailable in this browser.");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed) {
        stop();
        return;
      }
      setMarks(new Map());
      setRecording(true);
      setMessage("Listening… Stop when finished, or pause for 10 seconds.");
      if (window.AudioContext) {
        context = new AudioContext();
        const analyser = context.createAnalyser(),
          samples = new Uint8Array(analyser.fftSize);
        context.createMediaStreamSource(stream).connect(analyser);
        let last = Date.now();
        function listen() {
          analyser.getByteTimeDomainData(samples);
          if (
            Math.sqrt(
              samples.reduce((sum, x) => sum + ((x - 128) / 128) ** 2, 0) /
                samples.length,
            ) >= 0.015
          ) {
            last = Date.now();
            hadSpeech = true;
          } else if (Date.now() - last >= 10000) {
            stop();
            return;
          }
          frame = requestAnimationFrame(listen);
        }
        frame = requestAnimationFrame(listen);
      }
      segment();
    } catch (e: any) {
      stop();
      setMessage(e.message);
    } finally {
      setStarting(false);
    }
  }
  return { toggle, recording, starting, marks, message };
}
