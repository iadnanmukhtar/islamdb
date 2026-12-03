import type { AccountProfile } from "./services/LocalAuth.js";

declare module "express-serve-static-core" {
  interface Request {
    user?: AccountProfile | null;
    admin?: boolean;
    editMode?: boolean;
  }
}
