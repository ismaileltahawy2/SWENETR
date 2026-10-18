/** Reserved brand-story data. The zero-budget first release uses CSS scroll storytelling
 * instead of video scrubbing so no paid video generation is required. */
import type { ScrollScrubScene, ScrollScrubTheme } from "@/components/scroll-scrub/scroll-scrub";
export const scrollScrubTheme: ScrollScrubTheme = {
  accent: "#D7B56D",
  background: "#080807",
  ink: "#F7F0DF",
  muted: "#C0B8A6",
};
export const scrollScrubScenes: ScrollScrubScene[] = [
  { id: "network", label: "The network", poster: "/brand/swenetr-mark.svg", clip: "/assets/world/scene-01.mp4", title: "Trade, connected.", body: "A smarter route from supply to sale.", kicker: "SWENETR", tags: ["Merchant", "Supplier", "Customer"] },
];
