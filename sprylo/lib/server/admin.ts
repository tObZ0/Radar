import "server-only";
import { cookies } from "next/headers";
import { matchesHash } from "../gate";
import { ApiError } from "./http";

/** /admin exists only while ADMIN_PASSWORD_SHA256 is set. Only the hash is stored, so use a long random password. */
export const ADMIN_COOKIE = "sprylo_admin";
export const adminEnabled = () => Boolean(process.env.ADMIN_PASSWORD_SHA256);
export const adminPasswordOk = (password: string | undefined) => matchesHash(password, process.env.ADMIN_PASSWORD_SHA256);
export const isAdmin = async () => adminEnabled() && adminPasswordOk((await cookies()).get(ADMIN_COOKIE)?.value);

export async function requireAdmin() {
  if (!(await isAdmin())) throw new ApiError(401, "Sign in again.");
}
