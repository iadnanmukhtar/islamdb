export function createPhotoEditor(form: HTMLFormElement) {
  const field = <T extends HTMLElement>(name: string) => {
    const element = form.querySelector<T>("#community-photo-" + name);
    if (!element) throw new Error("Missing profile photo field " + name);
    return element;
  };
  const fields = {
    file: field<HTMLInputElement>("file"), zoom: field<HTMLInputElement>("zoom"),
    x: field<HTMLInputElement>("x"), y: field<HTMLInputElement>("y"), preview: field<HTMLImageElement>("preview"),
    crop: field<HTMLElement>("crop"), error: field<HTMLElement>("error"), apply: field<HTMLButtonElement>("apply"),
    reset: field<HTMLButtonElement>("reset"), remove: field<HTMLButtonElement>("remove")
  };
  const canvas = field<HTMLCanvasElement>("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas rendering is unavailable.");
  let image: HTMLImageElement | null = null, pending: string | null | undefined, generation = 0,
    dirty = false, drag: {x: number; y: number} | null = null, loading = false;
  const controls = ["zoom", "x", "y"] as const;
  function rect(image: HTMLImageElement) {
    const side =
      Math.min(image.naturalWidth, image.naturalHeight) /
      Number(fields.zoom.value);
    return {
      side,
      x: ((image.naturalWidth - side) * Number(fields.x.value)) / 100,
      y: ((image.naturalHeight - side) * Number(fields.y.value)) / 100,
    };
  }
  function draw() {
    if (!image || !ctx) return;
    const r = rect(image);
    ctx.clearRect(0, 0, 512, 512);
    ctx.drawImage(image, r.x, r.y, r.side, r.side, 0, 0, 512, 512);
    fields.reset.disabled =
      fields.zoom.value === "1" &&
      fields.x.value === "50" &&
      fields.y.value === "50";
    fields.apply.disabled = !dirty;
  }
  function defaults() {
    fields.zoom.value = "1";
    fields.x.value = fields.y.value = "50";
  }
  async function load(src: string, changed: boolean) {
    const request = ++generation;
    loading = true;
    const next = new Image();
    fields.error.textContent = "";
    fields.apply.disabled = true;
    try {
      await new Promise((resolve, reject) => {
        next.onload = resolve;
        next.onerror = () =>
          reject(
            new Error("This image could not be opened. Choose another photo."),
          );
        next.src = src;
      });
    } finally {
      if (request === generation) loading = false;
    }
    if (request !== generation) return;
    if (next.naturalWidth * next.naturalHeight > 40000000)
      throw new Error("Choose a photo smaller than 40 megapixels.");
    image = next;
    defaults();
    dirty = changed;
    fields.crop.hidden = false;
    draw();
  }
  fields.file.addEventListener("change", async () => {
    const file = fields.file.files?.[0];
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
        file.type,
      ) ||
      file.size > 5 * 1024 * 1024
    ) {
      fields.error.textContent = "Choose a PNG, JPEG, WebP, or GIF up to 5 MB.";
      fields.file.value = "";
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      await load(url, true);
    } catch (err) {
      fields.error.textContent = err instanceof Error ? err.message : String(err);
    } finally {
      URL.revokeObjectURL(url);
      fields.file.value = "";
    }
  });
  for (const key of controls)
    fields[key].addEventListener("input", () => {
      dirty = true;
      draw();
    });
  canvas.addEventListener("pointerdown", (event) => {
    if (!image) return;
    drag = { x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!drag || !image) return;
    const r = rect(image),
      scale = r.side / canvas.getBoundingClientRect().width;
    for (const [key, delta, room] of [
      ["x", event.clientX - drag.x, image.naturalWidth - r.side],
      ["y", event.clientY - drag.y, image.naturalHeight - r.side],
    ] as const) {
      if (room > 0)
        fields[key].value = String(
          Math.max(
            0,
            Math.min(
              100,
              Number(fields[key].value) - ((delta * scale) / room) * 100,
            ),
          ),
        );
    }
    drag = { x: event.clientX, y: event.clientY };
    dirty = true;
    draw();
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(event, () => {
      drag = null;
    });
  fields.reset.addEventListener("click", () => {
    defaults();
    dirty = true;
    draw();
  });
  fields.apply.addEventListener("click", () => {
    if (!image) return;
    pending = canvas.toDataURL("image/png");
    dirty = false;
    fields.preview.src = pending;
    fields.remove.disabled = false;
    draw();
    fields.error.textContent = "Crop applied. Save profile to keep it.";
  });
  fields.remove.addEventListener("click", () => {
    ++generation;
    loading = false;
    pending = null;
    dirty = false;
    image = null;
    fields.crop.hidden = true;
    fields.preview.src = fields.preview.dataset.fallback || "";
    fields.remove.disabled = true;
    fields.error.textContent = "Save profile to use your account photo again.";
  });
  return {
    reset(author: {photo?: string; avatarFallback?: string; accountPhoto?: string; customPhoto?: boolean}) {
      ++generation;
      loading = false;
      pending = undefined;
      dirty = false;
      image = null;
      drag = null;
      fields.file.value = "";
      fields.crop.hidden = true;
      fields.error.textContent = "";
      fields.preview.src = author.photo || author.avatarFallback || "";
      fields.preview.dataset.fallback =
        author.accountPhoto || author.avatarFallback;
      fields.remove.disabled = !author.customPhoto;
      if (author.customPhoto && author.photo)
        load(author.photo, false).catch((err) => {
          fields.error.textContent = err instanceof Error ? err.message : String(err);
        });
    },
    value() {
      if (loading) throw new Error("Wait for your photo to finish loading.");
      if (dirty)
        throw new Error("Apply your photo crop before saving the profile.");
      return pending;
    },
    cancel() {
      ++generation;
      loading = false;
      image = null;
      pending = undefined;
      dirty = false;
    },
  };
}
