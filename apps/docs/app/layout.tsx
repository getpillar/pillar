import { RootProvider } from "fumadocs-ui/provider";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import "./global.css";
import type { ReactNode } from "react";
import { baseOptions } from "@/app/layout.config";
import { source } from "@/lib/source";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="flex flex-col min-h-screen antialiased">
        <RootProvider
          search={{
            options: {
              type: "static",
            },
          }}
        >
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- Fumadocs pageTree type compatibility */}
          <DocsLayout tree={source.pageTree as any} {...baseOptions}>
            {children}
          </DocsLayout>
        </RootProvider>
      </body>
    </html>
  );
}
