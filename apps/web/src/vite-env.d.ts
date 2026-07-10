/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module "*.mdx" {
  import type { ComponentType } from "react";
  const component: ComponentType<Record<string, unknown>>;
  export default component;
}

import "react";

declare module "react" {
  // Override ReactNode to be compatible with React 19 types that got hoisted
  // This fixes TS2786 errors for libraries built for React 18 (e.g. lucide-react, react-router-dom)
  type ReactNode =
    | React.ReactElement
    | string
    | number
    | Iterable<React.ReactNode>
    | React.ReactPortal
    | boolean
    | null
    | undefined;
}
