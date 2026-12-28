import { createFileRoute } from "@tanstack/react-router";
import { AsmrBoard } from "#/components/asmr/AsmrBoard";

export const Route = createFileRoute("/asmr/")({ component: Asmr });

function Asmr() {
	return (
		<main className="px-4 pt-8 pb-10 text-(--sea-ink)">
			<div className="mx-auto max-w-3xl">
				<h1 className="m-0 text-4xl font-extrabold tracking-tight">
					ASMR Soundboard
				</h1>
				<p className="mt-1 mb-6 max-w-lg text-sm">
					Tap a block, drag across a few, or use your keyboard. Best with
					headphones.
				</p>
				<AsmrBoard />
			</div>
		</main>
	);
}
