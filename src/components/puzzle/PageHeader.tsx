import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { ProgressRing } from "./ProgressRing";

/** The top of a pack's or collection's page. */
export function PageHeader({
	title,
	share,
	children,
}: {
	title: string;
	/** Of it that's finished, from 0 to 1 */
	share: number;
	/** The line below the title */
	children: ReactNode;
}) {
	return (
		<header className="flex items-center gap-4 rounded-3xl bg-(--puzzle-band) p-4 md:gap-5 md:px-6 md:py-7">
			<Link
				to="/puzzle"
				aria-label="All packs"
				title="All packs"
				className="grid size-12 shrink-0 place-items-center rounded-full bg-(--puzzle-surface) text-(--sea-ink)! focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)"
			>
				<ArrowLeft className="size-5" aria-hidden />
			</Link>
			<div className="min-w-0 flex-1">
				<h1 className="m-0 text-2xl leading-[1.05] font-extrabold tracking-tight text-balance sm:text-4xl md:text-5xl">
					{title}
				</h1>
				<p className="mt-1.5 mb-0 text-[0.9375rem] font-semibold">{children}</p>
			</div>
			<ProgressRing
				share={share}
				className="size-14 text-(--sea-ink) [--puzzle-line:var(--puzzle-surface)] md:size-18"
			/>
		</header>
	);
}
