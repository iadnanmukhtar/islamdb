import type {APIEvent} from "@solidjs/start/server";
import { forwardProtocol } from "../../../../shared/protocol-proxy";
export function GET(event:APIEvent){ return forwardProtocol(event); }
export function POST(event:APIEvent){ return forwardProtocol(event); }
export function PUT(event:APIEvent){ return forwardProtocol(event); }
export function PATCH(event:APIEvent){ return forwardProtocol(event); }
export function DELETE(event:APIEvent){ return forwardProtocol(event); }
