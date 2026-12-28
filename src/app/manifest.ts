import type { MetadataRoute } from "next";
import { LOOK_BAR } from "@/lib/boot-scripts";

// Lets phones install Tagged to the home screen as a full-screen app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tagged",
    short_name: "Tagged",
    description: "Our projects and home maintenance",
    start_url: "/projects",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    // Mocha, the home look of the shared theme.
    background_color: LOOK_BAR.mocha,
    theme_color: LOOK_BAR.mocha,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
