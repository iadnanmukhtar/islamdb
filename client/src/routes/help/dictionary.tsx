import { HtmlHelpGuide } from "../../features/help/help-page";
import guide from "../../features/help/dictionary-guide.html?raw";

export default function DictionaryGuide() {
  return <HtmlHelpGuide guide="dictionary" markup={guide} />;
}
