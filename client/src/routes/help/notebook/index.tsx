import { HtmlHelpGuide } from "../../../features/help/help-page";
import guide from "../../../features/notebook/notebook-help.html?raw";

export default function NotebookGuide() {
  return <HtmlHelpGuide guide="notebook" markup={guide}>
    <p><a href="/help/notebook/sampler">Try the interactive Notebook Sampler</a> · <a href="/notebook">Open My Notebook</a> · <a href="/help/markdown">Markdown guide</a></p>
  </HtmlHelpGuide>;
}
