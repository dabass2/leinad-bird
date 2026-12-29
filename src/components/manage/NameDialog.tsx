import { useId, useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { useChange } from "#/lib/library/api";
import { ErrorText } from "./parts";

export function NameDialog({
	title,
	action,
	initial = "",
	onSave,
	onClose,
}: {
	title: string;
	action: string;
	initial?: string;
	onSave: (name: string) => Promise<unknown>;
	onClose: () => void;
}) {
	const [name, setName] = useState(initial);
	const change = useChange();
	const id = useId();
	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
				</DialogHeader>
				<form
					className="flex flex-col gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						change.mutate(() => onSave(name), { onSuccess: onClose });
					}}
				>
					<Label htmlFor={id}>Name</Label>
					<Input
						id={id}
						value={name}
						maxLength={100}
						required
						onChange={(e) => setName(e.target.value)}
					/>
					<ErrorText error={change.error} />
					<DialogFooter className="mt-3">
						<Button type="submit" disabled={!name.trim() || change.isPending}>
							{action}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
