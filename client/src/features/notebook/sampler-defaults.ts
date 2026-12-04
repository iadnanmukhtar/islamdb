import { notebookSampler } from "../../../../shared/notebook-sampler";

const markdownSamplerDefaults = { title: "Notebook Formatting Guide", markdown: notebookSampler.markdown };

export function samplerDefaults(sourceKey?: string) {
  if (sourceKey === notebookSampler.source_key) return notebookSampler;
  if (sourceKey === "general:650d1ea1-6c01-44b0-8d18-b9faa7174ad0") return markdownSamplerDefaults;
}
