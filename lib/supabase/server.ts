import { createServerClient as create } from "@supabase/ssr";
import { cookies } from "next/headers";
import { config } from "./config";
export async function createServerClient() {
  const jar = await cookies();
  const { url, key } = config();
  return create(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) =>
            jar.set(name, value, options),
          );
        } catch {
          /* Server Components read cookies refreshed by the proxy. */
        }
      },
    },
  });
}
