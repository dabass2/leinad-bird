import type { TPicture } from "#/lib/pictures/library";
import type { TProgress, TProgressIndex } from "#/lib/puzzle/storage";

/** A picture counts once it's been finished at any size. */
export const countFinished = (
	{ pictures }: { pictures: TPicture[] },
	{ finished }: TProgressIndex,
) => pictures.filter(({ id }) => finished[id]?.length).length;

/** What's happened with a picture at one size. */
export interface TSizeState {
	count: number;
	/** Of the save there is now, if any */
	progress: TProgress | undefined;
	/** Now or ever before */
	isFinished: boolean;
	playedAt: number;
}

/** The sizes a picture was started or finished at, from few pieces to many. */
export function sizesOf(
	imageId: string,
	{ started, finished }: TProgressIndex,
): TSizeState[] {
	const saves = started.filter((save) => save.imageId === imageId);
	const done = finished[imageId] ?? [];
	const counts = new Set([...saves.map(({ count }) => count), ...done]);
	return [...counts]
		.sort((a, b) => a - b)
		.map((count) => {
			const progress = saves.find((save) => save.count === count);
			return {
				count,
				progress,
				isFinished: done.includes(count),
				playedAt: progress?.playedAt ?? 0,
			};
		});
}

/** Never 100 before the last piece is in place. */
export function percentDone({
	progress,
}: Pick<TSizeState, "progress">): number {
	if (!progress) return 0;
	if (progress.isDone) return 100;
	return Math.min(99, Math.floor((progress.joined / progress.total) * 100));
}

export function describeSize(count: number, state: TSizeState | undefined) {
	const pieces = `${count.toLocaleString()} pieces`;
	if (state?.progress && !state.progress.isDone) {
		return `${pieces}, ${percentDone(state)}% done`;
	}
	return state?.isFinished ? `${pieces}, done` : pieces;
}
