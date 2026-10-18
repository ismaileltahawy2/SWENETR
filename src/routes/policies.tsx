import { createFileRoute } from "@tanstack/react-router";
import { PublicInfoPage } from "@/components/public-page";
export const Route = createFileRoute("/policies")({ component: () => <PublicInfoPage kind="policies" /> });
