import { createFileRoute } from "@tanstack/react-router";
import z from "zod";
import { ManagePage } from "#/components/manage/ManagePage";

export const Route = createFileRoute("/manage")({
	validateSearch: z.object({
		section: z.enum(["files", "collections"]).catch("files").default("files"),
		app: z.enum(["puzzle", "paint"]).catch("puzzle").default("puzzle"),
	}),
	head: () => ({
		meta: [{ title: "Manage" }, { name: "robots", content: "noindex" }],
	}),
	component: ManageRoute,
	ssr: false,
});

function ManageRoute() {
	const { section, app } = Route.useSearch();
	return <ManagePage section={section} app={app} />;
}
