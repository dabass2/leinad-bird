import { useRouter } from "@tanstack/react-router";
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";

/** While the library is loading. */
export function PuzzlesPending() {
	usePuzzleTheme();
	return (
		<main className="page-wrap grid place-items-center py-24">
			<Spinner className="size-12" />
		</main>
	);
}

/** When the library couldn't be loaded. */
export function PuzzlesError({ error }: { error: Error }) {
	const router = useRouter();
	usePuzzleTheme();
	return (
		<main className="page-wrap flex flex-col items-center gap-4 py-24 text-center">
			<h1 className="m-0 text-2xl font-extrabold tracking-tight">
				Couldn't load the puzzles
			</h1>
			<p className="m-0 text-muted-foreground">
				{error.message}. Your progress is still in this browser.
			</p>
			<Button onClick={() => router.invalidate()}>Try again</Button>
		</main>
	);
}
