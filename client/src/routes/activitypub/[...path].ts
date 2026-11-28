import type {APIEvent} from "@solidjs/start/server";
import { forwardProtocol } from "../../protocol-proxy";
export function GET(event:APIEvent){ return forwardProtocol(event); }
export function POST(event:APIEvent){ return forwardProtocol(event); }
