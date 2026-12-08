import nodemailer from "nodemailer";
import { requireAccount } from "../../account/api/requireAccount.js";
import Delivery from "../services/NotificationDelivery.js";
import type createLogger from "../../reader/services/Debug.js";
import runtime from "../../../runtime.js";

export type Logger = ReturnType<typeof createLogger>;
interface Actor {uid?: string | null; email?: string | null; provider?: string | null; name?: string}
export function ownsActivity(row: {user_uid?:string}, actor?: Actor | null) {
  return Boolean(actor?.uid && row.user_uid === actor.uid);
}
export function sameRecipient(row: {user_uid?:string; user_email?:string; user_provider?:string}, actor?: Actor | null) {
  return ownsActivity(row, actor) || Boolean(actor && row.user_email && row.user_email === actor.email && row.user_provider === actor.provider);
}
export function activityAccess(debug: Logger) {
  const verifyGoogle = requireAccount("Authentication required.");
  async function sendMail(message: Parameters<typeof Delivery.send>[1], failureLabel: string) {
    try {
      const {host,port,secure,auth} = runtime.settings.smtp;
      await Delivery.send(nodemailer.createTransport({host,port:Number(port),secure,auth}), message);
    } catch (error) { debug.error(failureLabel, error); }
  }
  return {verifyGoogle, sendMail};
}
