import { HtmlHelpGuide } from "../../features/help/help-page";
import guide from "../../features/help/epub-guide.html?raw";

export default function EpubGuide() {
  return <HtmlHelpGuide guide="epub" markup={guide} />;
}
