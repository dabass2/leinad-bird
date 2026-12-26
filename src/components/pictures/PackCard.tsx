import type { ReactNode } from "react";
import { type TPack, thumbUrl } from "#/lib/pictures/library";

function PackCover({ pack }: { pack: TPack }) {
	const [first, ...rest] = pack.pictures.slice(0, 3);
	return (
		<span className="flex aspect-4/3 gap-0.75 overflow-hidden rounded-2xl">
			<img
				src={thumbUrl(first.id)}
				alt=""
				loading="lazy"
				decoding="async"
				className="block h-full min-w-0 flex-2 object-cover"
			/>
			{rest.length > 0 && (
				<span className="flex min-w-0 flex-1 flex-col gap-0.75">
					{rest.map(({ id }) => (
						<img
							key={id}
							src={thumbUrl(id)}
							alt=""
							loading="lazy"
							decoding="async"
							className="block min-h-0 w-full flex-1 object-cover"
						/>
					))}
				</span>
			)}
		</span>
	);
}

/** What goes in the link to a pack. */
export function PackCard({
	pack,
	note = `${pack.pictures.length} pictures`,
	children,
}: {
	pack: TPack;
	note?: string;
	/** Next to the name */
	children?: ReactNode;
}) {
	return (
		<>
			<PackCover pack={pack} />
			<span className="mt-2.5 flex items-center gap-2.5">
				<span className="min-w-0 flex-1">
					<span className="block text-base leading-tight font-extrabold tracking-tight md:text-[1.0625rem]">
						{pack.name}
					</span>
					<span className="mt-0.5 block text-sm text-muted-foreground">
						{note}
					</span>
				</span>
				{children}
			</span>
		</>
	);
}
