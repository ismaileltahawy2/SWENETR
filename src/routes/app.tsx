import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/app")({
  component: AppRoute,
});

function AppRoute() {
  // The old /app screen is generic template preview content, not the SWENETR commerce OS.
  // Keep it out of the live product until a dedicated workspace is implemented.
  return <Navigate to="/dashboard" />;
}
