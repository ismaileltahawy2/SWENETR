import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/app")({
  component: AppRoute,
});

function AppRoute() {
  // The old /app screen was a generic template demo, not the SWENETR commerce OS.
  // Send users to the real merchant/customer account entry point instead of exposing mock data.
  return <Navigate to="/dashboard" />;
}
