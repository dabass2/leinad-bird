import { useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Spinner } from "#/components/ui/spinner";
import { addPasskey, canUsePasskeys } from "#/lib/auth/passkeys";
import { api, devicesQuery, useChange } from "#/lib/library/api";
import type { TDevice } from "#/types/library";
import { ConfirmButton, ErrorText } from "./parts";

/** Passkeys, and where the owner is signed in. */
export function DevicesDialog({ onClose }: { onClose: () => void }) {
	const { data: devices, error } = useQuery(devicesQuery);
	const change = useChange();

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Sign-in and devices</DialogTitle>
				</DialogHeader>
				<ErrorText error={error ?? change.error} />
				{!devices && !error && <Spinner className="size-6" />}
				{devices && (
					<>
						<Section title="Passkeys">
							<p className="m-0 text-sm text-(--sea-ink-soft)">
								Sign in with your face, fingerprint or device passcode. The
								password keeps working too.
							</p>
							{devices.passkeys.map((passkey) => (
								<Row key={passkey.id} device={passkey} verb="Added">
									<ConfirmButton
										trigger={
											<Button variant="ghost" size="sm">
												Remove
											</Button>
										}
										title="Remove this passkey?"
										description="It stops working on this site. Devices already signed in stay signed in."
										action="Remove"
										onConfirm={() =>
											change.mutate(() =>
												api.removeDevice("passkey", passkey.id),
											)
										}
									/>
								</Row>
							))}
							{canUsePasskeys() ? (
								<Button
									variant="outline"
									className="self-start"
									disabled={change.isPending}
									onClick={() => change.mutate(addPasskey)}
								>
									<KeyRound /> Add a passkey
								</Button>
							) : (
								<p className="m-0 text-sm">
									To add one, open this page over https.
								</p>
							)}
						</Section>
						<Section title="Signed in">
							{devices.sessions.map((session) => (
								<Row key={session.id} device={session} verb="Since">
									{session.isCurrent ? (
										<span className="text-sm font-medium">This device</span>
									) : (
										<Button
											variant="ghost"
											size="sm"
											disabled={change.isPending}
											onClick={() =>
												change.mutate(() =>
													api.removeDevice("session", session.id),
												)
											}
										>
											Sign out
										</Button>
									)}
								</Row>
							))}
						</Section>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="flex flex-col gap-2">
			<h3 className="m-0 text-base font-bold">{title}</h3>
			{children}
		</section>
	);
}

function Row({
	device,
	verb,
	children,
}: {
	device: TDevice;
	verb: string;
	children: ReactNode;
}) {
	const day = new Date(device.createdAt).toLocaleDateString("en-US", {
		dateStyle: "medium",
	});
	return (
		<div className="flex min-h-9 items-center justify-between gap-3">
			<div className="min-w-0 leading-snug">
				<div className="truncate text-sm font-semibold">{device.name}</div>
				<div className="text-xs text-(--sea-ink-soft)">
					{verb} {day}
				</div>
			</div>
			{children}
		</div>
	);
}
