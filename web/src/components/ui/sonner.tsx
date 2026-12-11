'use client';

import type { CSSProperties } from "react";
import { useTheme } from "next-themes";
import { Toaster as Sonner, ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      // Q87 M12: at the default offset a toast landed exactly on the "Ask Philip" button and on the
      // property page's sticky Schedule Viewing / Inquire bar. Lifted clear of both, on every page.
      offset={{ bottom: '6rem' }}
      mobileOffset={{ bottom: '5.5rem' }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
