import type { Metadata, Viewport } from "next";
import { applyPanelsScript, applyPreferencesScript, LOOK_BAR } from "@/lib/boot-scripts";
import { DialogKeys } from "@/components/scrim";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tagged",
  description: "Our projects and home maintenance",
  // Full-screen when opened from the iPhone home screen.
  appleWebApp: {
    capable: true,
    title: "Tagged",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  // Mocha's panel color; the head script swaps it when another look is picked.
  themeColor: LOOK_BAR.mocha,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The shared theme (theme/): data-theme is the look and data-size="auto" gives phones and
    // tablets the theme's touch sizes. The head script may change data-theme and add
    // data-glass / data-menu / data-duesoon before React loads.
    <html lang="en" data-theme="mocha" data-size="auto" className="h-full" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: applyPreferencesScript + applyPanelsScript }} />
      </head>
      <body className="app min-h-full flex flex-col">
        <DialogKeys />
        {children}
      </body>
    </html>
  );
}
