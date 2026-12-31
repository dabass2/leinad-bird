import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "#/components/ui/button";
import { shouldReloadForUpdate } from "#/lib/staleBuild";
import { Loading } from "./Loading";

/** When a page couldn't be opened, for routes without their own message. */
export function PageError({ error }: ErrorComponentProps) {
	const [isShown, setIsShown] = useState(false);

	useEffect(() => {
		if (shouldReloadForUpdate(error, sessionStorage)) window.location.reload();
		else setIsShown(true);
	}, [error]);

	if (!isShown) {
		return (
			<main className="py-24">
				<Loading />
			</main>
		);
	}
	return (
		<main className="page-wrap flex flex-col items-center gap-4 py-24 text-center">
			<h1 className="m-0 text-2xl font-extrabold tracking-tight">
				This page couldn't be opened
			</h1>
			<p className="m-0 text-muted-foreground">Reloading usually fixes it.</p>
			<Button onClick={() => window.location.reload()}>Reload</Button>
		</main>
	);
}
