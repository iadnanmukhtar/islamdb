import { HtmlHelpGuide } from "../../features/help/help-page";
import guide from "../../features/memorization/memorization-guide.html?raw";
import "../../features/memorization/mudhakkir.css";

export default function MudhakkirGuide() {
  return <HtmlHelpGuide guide="mudhakkir" markup={guide}>
    <p><a href="/quran/page?memorize">Open Practice</a> · <a href="/quran/review">Open my memorization progress</a> · <a href="/quran/settings#memorization">Memorization settings</a></p>
  </HtmlHelpGuide>;
}
