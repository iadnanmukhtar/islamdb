import { HtmlHelpGuide } from "../../features/help/help-page";
import guide from "../../features/help/quran-guide.html?raw";

export default function QuranGuide() {
  return <HtmlHelpGuide guide="quran" markup={guide} />;
}
