import { HtmlHelpGuide } from "../../features/help/help-page";
import guide from "../../features/help/hadith-guide.html?raw";

export default function HadithGuide() {
  return <HtmlHelpGuide guide="hadith" markup={guide} />;
}
