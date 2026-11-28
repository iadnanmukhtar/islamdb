import type {APIEvent} from "@solidjs/start/server";
import { forwardProtocol } from "../../../../../protocol-proxy";
export function GET(event:APIEvent){ return forwardProtocol(event); }
