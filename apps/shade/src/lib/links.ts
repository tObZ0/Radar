import { publicEnv } from "@/config";

/** Base URL for shareable links: configured public URL, else the current origin. */
export function appOrigin(): string {
  if (publicEnv.NEXT_PUBLIC_APP_URL) return publicEnv.NEXT_PUBLIC_APP_URL;
  return typeof window !== "undefined" ? window.location.origin : "";
}

/** Reusable pay link. The identity travels in the URL fragment, which browsers never send to servers. */
export function payLink(uri: string): string {
  return `${appOrigin()}/pay#to=${uri}`;
}
