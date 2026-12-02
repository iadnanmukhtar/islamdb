import { onMount, onCleanup, type JSX } from "solid-js";

// Number authored lines once. Soft wrapping changes their height, never their count.
export function NumberedNoteBody(p: { children: JSX.Element }) {
  let frame!: HTMLDivElement, gutter!: HTMLDivElement;
  onMount(() => {
    let raf = 0,
      disposed = false;
    function schedule() {
      if (!disposed && !raf) raf = requestAnimationFrame(draw);
    }
    function draw() {
      raf = 0;
      const root = Array.from(
        frame.querySelectorAll<HTMLElement>(
          ".notebook-note-preview,.community-rich-input,#notebook-editor",
        ),
      ).find((el) => el.getClientRects().length);
      if (!root) {
        gutter.replaceChildren();
        return;
      }
      let measured = root;
      const rect = root.getBoundingClientRect();
      if (root instanceof HTMLTextAreaElement) {
        const style = getComputedStyle(root);
        measured = document.createElement("div");
        for (const name of [
          "font",
          "line-height",
          "letter-spacing",
          "padding",
          "border",
          "box-sizing",
          "tab-size",
          "white-space",
          "overflow-wrap",
          "word-break",
          "direction",
          "text-align",
        ])
          measured.style.setProperty(name, style.getPropertyValue(name));
        Object.assign(measured.style, {
          position: "fixed",
          left: "-100000px",
          top: "0",
          width: rect.width + "px",
          visibility: "hidden",
        });
        for (const line of root.value.split("\n")) {
          const row = document.createElement("div");
          row.textContent = line || "\u200b";
          measured.append(row);
        }
        document.body.append(measured);
      }
      const centers: number[] = [];
      const range = document.createRange();
      const mark = (rect?: DOMRect) => {
        if (rect?.height) centers.push((rect.top + rect.bottom) / 2);
      };
      if (measured !== root) {
        for (const row of measured.children) {
          range.selectNodeContents(row); mark(range.getClientRects()[0]);
        }
      } else {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        let block: Element | null = null, startLine = true;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (node instanceof Element) {
            if(node.matches("br") && node.getClientRects().length) {
              if(startLine) mark(node.getBoundingClientRect());
              startLine=true;
            } else if (node.matches("hr,img") && node.getClientRects().length) {
              mark(node.getBoundingClientRect()); startLine=true;
            }
            continue;
          }
          const parent=node.parentElement;
          if (!parent || !node.textContent?.trim() || parent.closest("button,[hidden],.notebook-section-folded,.footnote-backref,.community-footnote-label")) continue;
          const line=parent.closest(".notebook-text-line,.notebook-rich-line,p,li,h1,h2,h3,h4,h5,h6,pre,td,th,dt,dd,div");
          if (line!==block) { block=line; startLine=true; }
          const parts=parent.closest("pre") ? node.textContent.split("\n") : [node.textContent];
          let offset=0;
          for (const [index,part] of parts.entries()) {
            if (startLine || index) {
              range.setStart(node,offset); range.setEnd(node,Math.min(node.textContent.length, offset+Math.max(1,part.length)));
              mark(range.getClientRects()[0]);
            }
            offset+=part.length+1; startLine=false;
          }
        }
      }
      const origin = measured.getBoundingClientRect().top;
      const offset =
        rect.top - frame.getBoundingClientRect().top - root.scrollTop;
      if (measured !== root) measured.remove();
      while (gutter.childElementCount > centers.length)
        gutter.lastElementChild!.remove();
      centers.forEach((center, i) => {
        let label = gutter.children[i] as HTMLElement | undefined;
        if (!label) {
          label = document.createElement("span");
          label.textContent = String(i + 1);
          gutter.append(label);
        }
        const top = offset + center - origin + "px";
        if (label.style.top !== top) label.style.top = top;
      });
    }
    const mutations = new MutationObserver((records) => {
      if (records.some((r) => !gutter.contains(r.target))) schedule();
    });
    mutations.observe(frame, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["hidden", "class", "style", "open"],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(frame);
    frame.addEventListener("input", schedule);
    frame.addEventListener("scroll", schedule, true);
    document.fonts.addEventListener("loadingdone", schedule);
    schedule();
    onCleanup(() => {
      disposed = true;
      cancelAnimationFrame(raf);
      mutations.disconnect();
      resize.disconnect();
      frame.removeEventListener("input", schedule);
      frame.removeEventListener("scroll", schedule, true);
      document.fonts.removeEventListener("loadingdone", schedule);
    });
  });
  return (
    <div ref={frame} class="notebook-numbered-body">
      <div ref={gutter} class="notebook-line-numbers" aria-hidden="true" />
      {p.children}
    </div>
  );
}
