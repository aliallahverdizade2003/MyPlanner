import { createBrowserClient as create } from "@supabase/ssr";
import { config } from "./config";
export function createBrowserClient() {
  const { url, key } = config();
  return create(url, key);
}
