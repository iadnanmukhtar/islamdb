import type {APIEvent} from "@solidjs/start/server";
import { forwardProtocol } from "../../../../protocol-proxy";
export function POST(event:APIEvent){ return forwardProtocol(event); }
