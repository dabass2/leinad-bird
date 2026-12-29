import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { KeyRound, LogOut } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Spinner } from "#/components/ui/spinner";
import { canUsePasskeys, signInWithPasskey } from "#/lib/auth/passkeys";
import { api, sessionQuery, useChange } from "#/lib/library/api";
import type { TLibraryApp } from "#/types/library";
import { CollectionsSection } from "./CollectionsSection";
import { DevicesDialog } from "./DevicesDialog";
import { FilesSection } from "./FilesSection";
import { ErrorText } from "./parts";

type TSection = "files" | "collections";

const TAB =
	"-mb-px border-b-2 px-1 py-2.5 text-base font-bold no-underline touch-manipulation";

export function ManagePage({
	section,
	app,
}: {
	section: TSection;
	app: TLibraryApp;
}) {
	const { data: session, error } = useQuery(sessionQuery);
	const signOut = useChange();
	const [isDevicesOpen, setIsDevicesOpen] = useState(false);

	if (!session) {
		return (
			<Page>
				{error ? <ErrorText error={error} /> : <Spinner className="size-6" />}
			</Page>
		);
	}
	if (!session.hasPassword) {
		return (
			<Page>
				<p className="max-w-prose">
					The server has no password yet, so nothing can be changed. Put a line
					such as <code>MANAGE_PASSWORD=something-long</code> in a file called{" "}
					<code>.env</code> next to <code>package.json</code>, then start the
					site again.
				</p>
			</Page>
		);
	}
	if (!session.signedIn) {
		return (
			<Page>
				<SignIn withPasskey={session.hasPasskey && canUsePasskeys()} />
			</Page>
		);
	}
	return (
		<Page
			action={
				<div className="flex">
					<Button variant="ghost" onClick={() => setIsDevicesOpen(true)}>
						<KeyRound /> Devices
					</Button>
					<Button
						variant="ghost"
						onClick={() => signOut.mutate(api.signOut)}
						disabled={signOut.isPending}
					>
						<LogOut /> Sign out
					</Button>
				</div>
			}
		>
			<ErrorText error={signOut.error} />
			{isDevicesOpen && (
				<DevicesDialog onClose={() => setIsDevicesOpen(false)} />
			)}
			<nav className="mb-6 flex gap-6 border-b border-(--line)">
				{(["files", "collections"] as const).map((name) => (
					<Link
						key={name}
						to="/manage"
						search={{ section: name, app }}
						aria-current={section === name ? "page" : undefined}
						className={`${TAB} ${
							section === name
								? "border-primary text-(--sea-ink)!"
								: "border-transparent text-(--sea-ink-soft)!"
						}`}
					>
						{name === "files" ? "Files" : "Collections"}
					</Link>
				))}
			</nav>
			{/* Hidden rather than removed, so uploads go on while on the other tab */}
			<div hidden={section !== "files"}>
				<FilesSection />
			</div>
			{section === "collections" && <CollectionsSection key={app} app={app} />}
		</Page>
	);
}

function Page({
	children,
	action,
}: {
	children: ReactNode;
	action?: ReactNode;
}) {
	return (
		<main className="page-wrap pt-8 pb-16">
			<div className="mb-3 flex min-h-9 items-center justify-between">
				<h1 className="m-0 text-3xl font-extrabold tracking-tight text-(--sea-ink)">
					Manage pictures
				</h1>
				{action}
			</div>
			{children}
		</main>
	);
}

function SignIn({ withPasskey }: { withPasskey: boolean }) {
	const [password, setPassword] = useState("");
	const signIn = useChange();
	const passkeySignIn = useChange();
	return (
		<div className="flex max-w-sm flex-col gap-6">
			{withPasskey && (
				<div className="flex flex-col gap-1">
					<Button
						size="lg"
						disabled={passkeySignIn.isPending}
						onClick={() => passkeySignIn.mutate(signInWithPasskey)}
					>
						<KeyRound /> Sign in with a passkey
					</Button>
					<ErrorText error={passkeySignIn.error} />
				</div>
			)}
			<form
				className="flex flex-col gap-3"
				onSubmit={(e) => {
					e.preventDefault();
					signIn.mutate(() => api.signIn(password));
				}}
			>
				{/* For password managers, which want a name to go with it */}
				<input
					type="text"
					name="username"
					autoComplete="username"
					value="manage"
					readOnly
					hidden
				/>
				<Label htmlFor="password">Password</Label>
				<Input
					id="password"
					type="password"
					autoComplete="current-password"
					value={password}
					onChange={(e) => setPassword(e.target.value)}
					aria-invalid={signIn.isError}
					required
				/>
				<ErrorText error={signIn.error} />
				<Button
					type="submit"
					size="lg"
					variant={withPasskey ? "outline" : "default"}
					disabled={signIn.isPending}
				>
					{signIn.isPending && <Spinner />} Sign in
				</Button>
			</form>
		</div>
	);
}
