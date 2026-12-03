import type {RequestHandler} from "express";
import nodemailer from "nodemailer";
import GoogleAuth from "../../account/services/GoogleAuth.js";
import Delivery from "../services/NotificationDelivery.js";
import type createLogger from "../../reader/services/Debug.js";
import runtime from "../../../runtime.js";

export type Logger = ReturnType<typeof createLogger>;
interface Actor {uid?: string | null; email?: string | null; provider?: string | null; name?: string}
export function ownsActivity(row: {user_uid?:string; user_email?:string; user_provider?:string}, actor?: Actor | null) {
  if (!actor) return false;
  return row.user_uid === actor.uid || Boolean(row.user_email && row.user_email === actor.email && row.user_provider === actor.provider);
}
export function activityAccess(debug: Logger) {
  const verifyGoogle: RequestHandler = async (req,res,next) => {
    try {
      req.user = await GoogleAuth.verifyRequest(req);
      if (!req.user) { res.status(401).json({error:"Authentication required."}); return; }
      next();
    } catch (error) {
      debug.error("Auth error:",error);
      res.status(401).json({error:"Invalid authentication token."});
    }
  };
  async function sendMail(message: Parameters<typeof Delivery.send>[1], failureLabel: string) {
    try {
      const {host,port,secure,auth} = runtime.settings.smtp;
      await Delivery.send(nodemailer.createTransport({host,port:Number(port),secure,auth}), message);
    } catch (error) { debug.error(failureLabel, error); }
  }
  return {verifyGoogle, sendMail};
}
