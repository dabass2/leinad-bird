import { createFileRoute } from "@tanstack/react-router";
import { AsmrBoard } from "#/components/asmr/AsmrBoard";

export const Route = createFileRoute("/asmr/")({ component: Asmr });

function Asmr() {
	return (
		<main className="asmr-sky px-4 pt-8 pb-16">
			<div className="mx-auto max-w-3xl">
				<h1 className="m-0 text-4xl font-extrabold tracking-tight">
					ASMR Soundboard
				</h1>
				<p className="mt-1 mb-6 max-w-lg text-sm">
					An ASMR parkour map without the falling. Tap a block, drag across them
					to run, or use your keyboard. Best with headphones.
				</p>
				<AsmrBoard />
			</div>
		</main>
	);
}
