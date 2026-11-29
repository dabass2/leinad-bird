import { createFileRoute } from "@tanstack/react-router";
import { MapEditor } from "#/components/battle/editor/MapEditor";
import { useViewportSize } from "#/hooks/useViewportSize";
import { HEADER_FOOTER_CHROME_PX } from "#/lib/typers/settings";

export const Route = createFileRoute("/games/battle-editor")({
	component: RouteComponent,
	ssr: false,
});

function RouteComponent() {
	const { height } = useViewportSize(HEADER_FOOTER_CHROME_PX);
	return <MapEditor height={height} />;
}
