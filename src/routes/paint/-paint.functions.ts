import { createServerFn } from "@tanstack/react-start";
import z from "zod";
import {
	deletePaintCanvas,
	getPaintCanvas,
	getPaintCanvases,
	upsertPaintCanvas,
} from "#/db/queries";
import { upgradeLegacyState } from "#/lib/paint/document";
import type {
	TLegacyPaintState,
	TPaintDocument,
	TSavedCanvas,
} from "#/types/paint";

const canvasIdSchema = z.uuid();

const pointsSchema = z.array(z.number()).max(300_000);
const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const pagePointSchema = z.tuple([z.number(), z.number()]);
/** Raster images only: an SVG could carry markup of its own. */
const imageSchema = (maxLength: number) =>
	z
		.string()
		.max(maxLength)
		.regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);
const thumbnailSchema = imageSchema(400_000);

const regionsSchema = z
	.array(
		z.object({
			id: z.string().max(64),
			number: z.number(),
			labelPosition: z.object({ x: z.number(), y: z.number() }),
			points: pointsSchema,
		}),
	)
	.max(1_000);

const legacyStateSchema = z.object({
	strokes: z.array(
		z.object({
			id: z.string(),
			regionId: z.string(),
			points: pointsSchema,
			color: colorSchema,
			strokeWidth: z.number().positive(),
			isEraser: z.boolean().optional(),
		}),
	),
	fills: z.record(z.string(), colorSchema),
	regions: regionsSchema,
}) satisfies z.ZodType<TLegacyPaintState>;

const opSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("stroke"),
		brush: z.enum(["pen", "pencil", "marker", "crayon", "airbrush"]),
		color: colorSchema,
		size: z.number().positive().max(2_000),
		opacity: z.number().min(0).max(1),
		points: pointsSchema,
		erase: z.boolean().optional(),
		tilt: z.number().min(1).max(10).optional(),
		clip: pagePointSchema.optional(),
	}),
	z.object({
		type: z.literal("fill"),
		color: colorSchema,
		spans: z.array(z.int().min(0).max(4096)).max(3_000_000),
	}),
	z.object({
		type: z.literal("region"),
		color: colorSchema,
		at: pagePointSchema,
	}),
	z.object({ type: z.literal("clear") }),
]);

const numberArtSchema = z.object({
	kind: z.literal("numbers"),
	width: z.int().min(1).max(2048),
	height: z.int().min(1).max(2048),
	colors: z.array(colorSchema).min(1).max(100),
	areas: z
		.array(
			z.object({
				number: z.int().min(1).max(100),
				x: z.number(),
				y: z.number(),
				radius: z.number().positive(),
			}),
		)
		.min(1)
		.max(20_000),
	lines: z
		.string()
		.max(5_000_000)
		.regex(/^[MLQ\d. -]*$/),
	runs: z.array(z.int().min(0)).max(2_000_000),
});

const documentSchema = z.object({
	version: z.literal(2),
	width: z.int().min(1).max(4096),
	height: z.int().min(1).max(4096),
	art: z.discriminatedUnion("kind", [
		z.object({ kind: z.literal("blank") }),
		z.object({ kind: z.literal("picture"), id: z.string().max(64) }),
		z.object({
			kind: z.literal("regions"),
			regions: regionsSchema,
			lineWidth: z.number().positive().max(100),
		}),
		z.object({ kind: z.literal("image"), src: imageSchema(6_000_000) }),
		numberArtSchema,
	]),
	base: imageSchema(24_000_000).optional(),
	ops: z.array(opSchema).max(50_000),
	thumbnail: thumbnailSchema.optional(),
}) satisfies z.ZodType<TPaintDocument>;

const isLegacy = (state: unknown) =>
	typeof state === "object" && state !== null && !("version" in state);

/**
 * Null means nothing is saved under this id. A canvas that is saved but can't
 * be read throws instead, so the editor never autosaves a blank page over it.
 */
export const getPaintDocument = createServerFn({ method: "GET" })
	.inputValidator(z.object({ canvasId: canvasIdSchema }))
	.handler(async ({ data }): Promise<TPaintDocument | null> => {
		const raw = await getPaintCanvas(data.canvasId);
		if (!raw) return null;
		const state: unknown = JSON.parse(raw);
		return isLegacy(state)
			? upgradeLegacyState(legacyStateSchema.parse(state))
			: documentSchema.parse(state);
	});

/** Lists canvases with just enough to show a preview of each. */
export const listPaintCanvases = createServerFn({ method: "POST" })
	.inputValidator(z.object({ canvasIds: z.array(canvasIdSchema).max(200) }))
	.handler(async ({ data }): Promise<TSavedCanvas[]> => {
		const rows = await getPaintCanvases(data.canvasIds);
		return rows.flatMap((row): TSavedCanvas[] => {
			const canvas = { id: row.id, updatedAt: row.updatedAt.getTime() };
			try {
				const state = JSON.parse(row.state);
				if (isLegacy(state)) {
					const legacy = legacyStateSchema.parse(state);
					return [{ ...canvas, thumbnail: null, legacy }];
				}
				const thumbnail = thumbnailSchema.safeParse(state.thumbnail);
				return [{ ...canvas, thumbnail: thumbnail.data ?? null, legacy: null }];
			} catch {
				console.warn(`Skipping unreadable paint canvas ${row.id}`);
				return [];
			}
		});
	});

export const deletePaintCanvasById = createServerFn({ method: "POST" })
	.inputValidator(z.object({ canvasId: canvasIdSchema }))
	.handler(async ({ data }) => {
		await deletePaintCanvas(data.canvasId);
		return { success: true };
	});

export const savePaintDocument = createServerFn({ method: "POST" })
	.inputValidator(
		z.object({ canvasId: canvasIdSchema, document: documentSchema }),
	)
	.handler(async ({ data }) => {
		await upsertPaintCanvas(data.canvasId, JSON.stringify(data.document));
		return { success: true };
	});
