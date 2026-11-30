import { createFileRoute } from "@tanstack/react-router";
import { BattleMap } from "#/components/battle/BattleMap";
import { useViewportSize } from "#/hooks/useViewportSize";
import { HEADER_FOOTER_CHROME_PX } from "#/lib/typers/settings";

export const Route = createFileRoute("/games/battle")({
	component: RouteComponent,
	ssr: false,
});

function RouteComponent() {
	const { height } = useViewportSize(HEADER_FOOTER_CHROME_PX);
	return <BattleMap height={height} />;
}
