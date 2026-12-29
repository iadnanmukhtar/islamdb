import { getRequestEvent, isServer } from "solid-js/web";
import { PageMetadata } from "../shared/page-metadata";
import { onMount, createResource, createEffect } from "solid-js";
import { json } from "../shared/data";
import markup from "../features/public-pages/mcp.html?raw";
import "../features/public-pages/mcp.css";

export default function McpOverview() {
  const origin = isServer ? new URL(getRequestEvent()!.request.url).origin : location.origin;
  let root!: HTMLDivElement;
  const [tools] = createResource(
    async () => (await json("/mcp-schema")).tools as { name: string }[],
  );
  onMount(() =>
    createEffect(() => {
      const list = root.querySelector("[data-tool-list]");
      if (list && tools())
        list.replaceChildren(
          ...tools()!.map((tool) => {
            const pill = document.createElement("span");
            pill.className = "ux-pill";
            pill.textContent = tool.name;
            return pill;
          }),
        );
    }),
  );
  async function activate(e: MouseEvent) {
    const button = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.dataset.mcpCopyTarget) {
      const target = document.getElementById(button.dataset.mcpCopyTarget);
      if (!target) return;
      let status = "Copied to clipboard.";
      try {
        await navigator.clipboard.writeText(target.textContent?.trim() || "");
      } catch {
        status =
          "Could not copy automatically. Select and copy the text manually.";
      }
      root
        .querySelectorAll("[data-mcp-copy-status]")
        .forEach((e) => (e.textContent = status));
    }
  }
  return (
    <>
      <PageMetadata browserTitle="AI search for Quran and hadith" title="Hadith Unlocked for AI | Search the Quran and hadith" description="Use your AI app to find an ayah, look up a hadith, or read tafsir. Follow the references to read the sources yourself." />
      <div
        class="mcp-marketing-page"
        ref={root}
        onClick={activate}
        innerHTML={markup.replaceAll("{{MCP_ENDPOINT}}", origin + "/mcp")}
      />
    </>
  );
}
