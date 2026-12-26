import { createFileRoute } from "@tanstack/react-router";
import { PaintWorkspace } from "#/components/paint/PaintWorkspace";

export const Route = createFileRoute("/paint/$canvasId")({
	component: RouteComponent,
	ssr: false,
	head: () => ({
		meta: [
			{
				// Reach under the notch and home bar; the editor pads around them
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
		],
	}),
});

function RouteComponent() {
	const { canvasId } = Route.useParams();
	return (
		<PaintWorkspace
			// Remount so switching canvases starts from fresh tool/view state
			key={canvasId}
			canvasId={canvasId}
		/>
	);
}
