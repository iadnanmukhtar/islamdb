import { unsubscribePost } from "../../../../features/account/email-unsubscribe-post";
import type { APIEvent } from "@solidjs/start/server";

export function POST(event: APIEvent) { return unsubscribePost(event); }
