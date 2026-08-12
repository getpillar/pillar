import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

export const baseOptions: BaseLayoutProps = {
  nav: {
    title: (
      <div className="flex items-center gap-3 font-semibold group">
        <img
          src="/logo-dark.png"
          alt="Pillar Logo"
          className="h-8 w-auto dark:block hidden transition-transform group-hover:scale-105"
        />
        <img
          src="/logo-light.png"
          alt="Pillar Logo"
          className="h-8 w-auto dark:hidden block transition-transform group-hover:scale-105"
        />
        <div className="flex flex-col text-left">
          <span className="text-base font-bold tracking-wide leading-none text-fd-foreground">
            PILLAR
          </span>
          <span className="text-[9px] text-fd-muted-foreground tracking-widest uppercase font-mono mt-0.5">
            Documentation
          </span>
        </div>
      </div>
    ),
  },
  links: [
    {
      text: "Pillar Platform App",
      url: "http://localhost:3000",
      external: true,
    },
  ],
};
