import { source } from "@/lib/source";
import { createFromSource } from "fumadocs-core/search/server";

// Cache statically so both Cloudflare Pages (`output: "export"`) and Next server builds succeed.
export const revalidate = false;

export const { staticGET: GET } = createFromSource(source);
