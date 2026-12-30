/** The first pictures of a pack, side by side. */
export function PackCover({
	pictures,
}: {
	pictures: { id: string | number; smallUrl: string }[];
}) {
	const [first, ...rest] = pictures.slice(0, 3);
	return (
		<span className="flex aspect-4/3 gap-0.75 overflow-hidden rounded-2xl">
			<img
				src={first.smallUrl}
				alt=""
				loading="lazy"
				decoding="async"
				className="block h-full min-w-0 flex-2 object-cover"
			/>
			{rest.length > 0 && (
				<span className="flex min-w-0 flex-1 flex-col gap-0.75">
					{rest.map(({ id, smallUrl }) => (
						<img
							key={id}
							src={smallUrl}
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
