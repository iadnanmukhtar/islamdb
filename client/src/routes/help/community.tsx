import { HtmlHelpGuide } from "../../features/help/help-page";
import guide from "../../features/help/community-guide.html?raw";

export default function CommunityGuide() {
  return <HtmlHelpGuide guide="community" markup={guide} />;
}
