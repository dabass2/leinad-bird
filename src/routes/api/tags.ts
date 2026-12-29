import { createFileRoute } from "@tanstack/react-router";
import { ownerOnly } from "#/lib/library/server/http.server";
import { listTags } from "#/lib/library/server/pictures.server";

export const Route = createFileRoute("/api/tags")({
	server: { handlers: { GET: ownerOnly(listTags) } },
});
