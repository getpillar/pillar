import { docs, meta } from "@/.source";
import { createMDXSource } from "fumadocs-mdx";
import { loader, type VirtualFile } from "fumadocs-core/source";

const mdxSource = createMDXSource(docs, meta);

export const source = loader({
  baseUrl: "/docs",
  source: {
    ...mdxSource,
    files:
      typeof mdxSource.files === "function"
        ? (mdxSource.files as () => VirtualFile[])()
        : mdxSource.files,
  },
});
