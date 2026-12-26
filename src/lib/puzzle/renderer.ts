import type { TRect } from "./game";
import { bevelWidth, OUTLINE_UNITS, type TShapes } from "./mesh";
import { cellSize, type TCuts } from "./shapes";
import { GpuTimer, type TFrameCounts } from "./stats";

export interface TCamera {
	x: number;
	y: number;
	scale: number;
}

/** Red, green, blue and alpha, each 0–1 */
export type TColor = [number, number, number, number];

/** Pieces that move together. */
export interface TRenderGroup {
	pieces: number[];
	/** Offset from the solved position */
	x: number;
	y: number;
	/** Height above the table, which sets the shadow; 0 for none */
	lift: number;
}

interface TRenderTray {
	rect: TRect;
	/** Height of the bar on top of it, in CSS px */
	bar: number;
	color: TColor;
	isTarget: boolean;
}

export interface TRenderView {
	camera: TCamera;
	dpr: number;
	board: TColor;
	line: TColor;
	accent: TColor;
	/** Boxes over the board and what's on it, but beneath loose pieces */
	trays: TRenderTray[];
	/** Outlines to draw on top */
	flashes: { pieces: number[]; x: number; y: number; alpha: number }[];
}

const VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in uint aPiece;
layout(location = 1) in vec4 aPlace; // x, y, lift, place in the pile
layout(location = 2) in float aFlash;
uniform highp isampler2D uOutlines;
uniform highp usampler2D uFaces;
uniform ivec4 uLayout; // points and corners per piece, pieces per texture row, grid columns
uniform bool uRim; // draws the strip inside the outline, rather than the face
uniform vec2 uCell;
uniform vec2 uGrid;
uniform float uInset;
uniform float uShadow; // 1 to draw shadows
uniform float uCount;
uniform vec3 uCamera; // x, y, scale; in canvas pixels
uniform vec2 uCanvas;
out vec2 vUv;
out float vShade;
flat out float vFlash;

const float CREASE = 0.8660254; // sharper turns than 30 degrees stay crisp

ivec2 slot(int piece) {
	return ivec2(piece % uLayout.z, piece / uLayout.z);
}

vec2 outlinePoint(int piece, int i) {
	ivec2 at = slot(piece);
	int point = (i + uLayout.x) % uLayout.x;
	ivec2 inCell = texelFetch(uOutlines, ivec2(at.x * uLayout.x + point, at.y), 0).xy;
	// Added up as whole numbers, so neighbours share exactly the same points
	ivec2 cell = ivec2(piece % uLayout.w, piece / uLayout.w);
	return vec2(cell * ${OUTLINE_UNITS} + inCell) * (uCell / ${OUTLINE_UNITS}.0);
}

// Unit vector pointing into the piece from one side of its outline
vec2 inward(vec2 from, vec2 to) {
	vec2 along = to - from;
	float size = length(along);
	return size > 0.0 ? vec2(-along.y, along.x) / size : vec2(0.0);
}

void main() {
	int piece = int(aPiece);
	vec2 position;
	vShade = 0.0;
	if (uRim) {
		// Six corners per side of the outline, making two triangles
		int side = gl_VertexID / 6;
		int corner = gl_VertexID % 6;
		bool isEnd = corner == 1 || corner == 2 || corner == 4;
		bool isInner = corner == 2 || corner == 4 || corner == 5;
		vec2 from = outlinePoint(piece, side);
		vec2 to = outlinePoint(piece, side + 1);
		vec2 own = inward(from, to);
		vec2 other = isEnd
			? inward(to, outlinePoint(piece, side + 2))
			: inward(outlinePoint(piece, side - 1), from);
		float turn = dot(own, other);
		position = isEnd ? to : from;
		// Meets the neighbouring strip halfway, so there's no gap or overlap
		if (isInner) position += (own + other) / max(0.5, 1.0 + turn) * uInset;
		// Lit from the top left
		vec2 facing = turn < CREASE ? own : (own + other) * 0.5;
		vShade = (facing.x + facing.y) * 0.70710678;
	} else {
		ivec2 at = slot(piece);
		uint point = texelFetch(uFaces, ivec2(at.x * uLayout.y + gl_VertexID, at.y), 0).x;
		position = outlinePoint(piece, int(point));
	}
	vFlash = aFlash;
	vUv = position / uGrid;
	vec2 world = position + aPlace.xy + uShadow * aPlace.z * vec2(0.6, 1.0);
	vec2 at = (world * uCamera.z + uCamera.xy) / uCanvas;
	// Shadows go just below their own piece, but above everything under it
	float height = (aPlace.w - uShadow * 0.5) / (uCount + 1.0);
	gl_Position = vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 1.0 - height * 2.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
in float vShade;
flat in float vFlash;
uniform sampler2D uPicture;
uniform float uBevel;
uniform float uShadow;
uniform vec4 uFlash; // transparent unless drawing flashes
out vec4 color;

void main() {
	// Slightly sharper than the default choice of mipmap
	vec3 picture = texture(uPicture, vUv, -0.5).rgb;
	float bevel = min(1.0, abs(vShade) * 1.5) * uBevel;
	picture = mix(picture, vec3(vShade > 0.0 ? 1.0 : 0.0), bevel);
	color = mix(vec4(picture, 1.0), vec4(0.0, 0.0, 0.0, 0.3), uShadow);
	if (uFlash.a > 0.0) color = vec4(uFlash.rgb, 1.0) * uFlash.a * vFlash;
}`;

const UNIFORMS = [
	"uOutlines",
	"uFaces",
	"uLayout",
	"uRim",
	"uCell",
	"uGrid",
	"uInset",
	"uShadow",
	"uCount",
	"uCamera",
	"uCanvas",
	"uPicture",
	"uBevel",
	"uFlash",
] as const;

const FLASH_WIDTH_PX = 3;
const BORDER_PX = 2;
/** For the tray a held piece would go in */
const TARGET_BORDER_PX = 4;
/** The mark in a tray's corner that it's resized by */
const GRIP = { length: 12, thickness: 3, inset: 4 };
const BEVEL_STRENGTH = 0.38;
/** What's sent per piece each frame: its number, x, y, lift, place, flash */
const INSTANCE_FIELDS = 6;
const INSTANCE_BYTES = INSTANCE_FIELDS * 4;

/** Below this, pieces get large on screen and are cheap to keep smooth */
const MANY_PIECES = 200;
/**
 * How smooth to make curves: `steps` for each, while pieces are up to `maxPx`
 * canvas pixels across. Any more wouldn't show.
 */
const DETAIL = [
	{ steps: 3, maxPx: 24 },
	{ steps: 4, maxPx: 50 },
	{ steps: 10, maxPx: Number.POSITIVE_INFINITY },
];

/** The levels of detail to build shapes at, from rough to smooth. */
export const levelsFor = (count: number) =>
	count > MANY_PIECES ? DETAIL.map(({ steps }) => steps) : [16];

/** Everything that lives on the GPU, and is gone if the context is lost. */
interface TResources {
	program: WebGLProgram;
	uniforms: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
	/** One per level of detail */
	shapes: { outlines: WebGLTexture; faces: WebGLTexture }[];
	vertexArray: WebGLVertexArrayObject;
	instances: WebGLBuffer;
	picture: WebGLTexture;
}

/**
 * Draws the puzzle with WebGL. The GPU keeps the shape of every piece, so each
 * frame is drawn from scratch at full sharpness, whatever the zoom. All that's
 * sent again is where the pieces on screen are: a frame costs as much as what
 * is visible, not as much as the whole puzzle.
 */
export class PuzzleRenderer {
	private readonly gl: WebGL2RenderingContext;
	private readonly bevel: number;
	private readonly count: number;
	/** The same memory as two types, as piece numbers are whole */
	private readonly instanceFloats: Float32Array;
	private readonly instanceInts: Uint32Array;
	private readonly abort = new AbortController();
	private resources: TResources;
	private counts: TFrameCounts = {
		drawCalls: 0,
		fills: 0,
		triangles: 0,
		pieces: 0,
		outlinePoints: 0,
	};
	/** Only there while measuring */
	private gpuTimer: GpuTimer | null = null;

	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly cuts: TCuts,
		/** One per level in `levelsFor`. Kept, like the picture, in case the context is lost */
		private readonly shapes: TShapes[],
		private picture: HTMLImageElement,
		onRestored: () => void,
	) {
		const gl = canvas.getContext("webgl2", {
			alpha: true,
			antialias: true,
			depth: true,
			premultipliedAlpha: true,
		});
		if (!gl) throw new Error("WebGL isn't supported here");
		this.gl = gl;
		this.count = cuts.grid.cols * cuts.grid.rows;
		this.bevel = bevelWidth(cuts);
		// Room for every piece, plus every piece flashing
		this.instanceFloats = new Float32Array(this.count * 2 * INSTANCE_FIELDS);
		this.instanceInts = new Uint32Array(this.instanceFloats.buffer);
		this.resources = this.createResources();

		// iOS drops contexts of pages left in the background
		const { signal } = this.abort;
		canvas.addEventListener(
			"webglcontextlost",
			// Without this it's never given back
			(e) => e.preventDefault(),
			{ signal },
		);
		canvas.addEventListener(
			"webglcontextrestored",
			() => {
				this.resources = this.createResources();
				// The old one's extension and queries went with the context
				if (this.gpuTimer) this.gpuTimer = new GpuTimer(gl);
				onRestored();
			},
			{ signal },
		);
	}

	/** Swaps in another copy of the picture, decoding it off the main thread. */
	async setPicture(image: HTMLImageElement) {
		const limit = this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE);
		if (image.naturalWidth > limit || image.naturalHeight > limit) return;
		const bitmap = await createImageBitmap(image).catch(() => null);
		if (!this.abort.signal.aborted) {
			this.picture = image;
			this.uploadPicture(bitmap ?? image);
		}
		bitmap?.close();
	}

	/** Turns timing the GPU on or off. */
	setMeasuring(isMeasuring: boolean) {
		this.gpuTimer?.dispose();
		this.gpuTimer = isMeasuring ? new GpuTimer(this.gl) : null;
	}

	/** About the last frame, other than the time it took the GPU. */
	readStats(now: number) {
		const { gl, canvas, picture } = this;
		const info = gl.getExtension("WEBGL_debug_renderer_info");
		const shapeBytes = this.shapes.reduce(
			(sum, { outlines, faces }) =>
				sum + outlines.byteLength + faces.byteLength,
			0,
		);
		return {
			...this.counts,
			gpuMs: this.gpuTimer?.read(now) ?? null,
			totalPieces: this.count,
			canvas: { width: canvas.width, height: canvas.height },
			// Four bytes per pixel, and a third more for the mipmaps
			textureBytes:
				(picture.naturalWidth * picture.naturalHeight * 4 * 4) / 3 + shapeBytes,
			gpu: String(
				gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
			),
		};
	}

	/** Draws the given groups, from bottom to top, and no other pieces. */
	render(groups: TRenderGroup[], view: TRenderView) {
		if (this.gl.isContextLost()) return;
		if (this.gpuTimer) this.gpuTimer.time(() => this.paint(groups, view));
		else this.paint(groups, view);
	}

	private paint(groups: TRenderGroup[], view: TRenderView) {
		const { gl } = this;
		const canvas = this.canvas;
		const cuts = this.cuts;
		const { uniforms } = this.resources;
		const { camera, dpr } = view;
		const scale = camera.scale * dpr;

		const cell = cellSize(cuts.grid);
		const cellPixels = cell.min * scale;

		const { visible, lifted, flashing } = this.collect(groups, view);
		this.counts.drawCalls = 0;
		this.counts.fills = 0;
		this.counts.triangles = 0;

		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		const board = { x: 0, y: 0, ...cuts.grid };
		this.fillRect(view, board, BORDER_PX * dpr, view.line);
		this.fillRect(view, board, 0, view.board);

		const wanted = DETAIL.findIndex(({ maxPx }) => cellPixels <= maxPx);
		const level = Math.min(wanted, this.shapes.length - 1);
		const { points, corners, perRow } = this.shapes[level];
		const rimCorners = points * 6;
		this.counts.pieces = visible;
		this.counts.outlinePoints = points;
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, this.resources.shapes[level].outlines);
		gl.activeTexture(gl.TEXTURE2);
		gl.bindTexture(gl.TEXTURE_2D, this.resources.shapes[level].faces);

		gl.uniform4i(uniforms.uLayout, points, corners, perRow, cuts.grid.cols);
		gl.uniform2f(uniforms.uCell, cell.w, cell.h);
		gl.uniform2f(uniforms.uGrid, cuts.grid.width, cuts.grid.height);
		gl.uniform1f(uniforms.uCount, this.count);
		gl.uniform2f(uniforms.uCanvas, canvas.width, canvas.height);
		gl.uniform3f(uniforms.uCamera, camera.x * dpr, camera.y * dpr, scale);
		gl.uniform1f(uniforms.uInset, this.bevel);
		gl.uniform1f(uniforms.uBevel, BEVEL_STRENGTH);
		gl.uniform4f(uniforms.uFlash, 0, 0, 0, 0);

		gl.uniform1f(uniforms.uShadow, 0);
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		const drawPieces = (count: number) => {
			gl.uniform1i(uniforms.uRim, 0);
			this.drawInstances(corners, count);
			gl.uniform1i(uniforms.uRim, 1);
			this.drawInstances(rimCorners, count);
		};
		// Pieces on the board come after the lifted ones, and go below the trays
		this.pointAtInstance(lifted);
		drawPieces(visible - lifted);
		this.pointAtInstance(0);
		for (const tray of view.trays) this.drawTray(view, tray);
		drawPieces(lifted);
		// Then darken whatever ended up visible beneath each shadow
		gl.uniform1i(uniforms.uRim, 0);
		gl.uniform1f(uniforms.uShadow, 1);
		gl.depthMask(false);
		gl.enable(gl.BLEND);
		this.drawInstances(corners, lifted);
		gl.disable(gl.DEPTH_TEST);
		// Clearing the depths needs this on
		gl.depthMask(true);

		if (!flashing) return;
		this.pointAtInstance(visible);
		gl.uniform1i(uniforms.uRim, 1);
		gl.uniform1f(uniforms.uShadow, 0);
		gl.uniform1f(uniforms.uInset, (FLASH_WIDTH_PX * dpr) / scale);
		gl.uniform4f(uniforms.uFlash, ...view.accent);
		this.drawInstances(rimCorners, flashing);
		this.pointAtInstance(0);
	}

	dispose() {
		this.abort.abort();
		this.gpuTimer?.dispose();
		const { gl, resources } = this;
		gl.deleteTexture(resources.picture);
		for (const { outlines, faces } of resources.shapes) {
			gl.deleteTexture(outlines);
			gl.deleteTexture(faces);
		}
		gl.deleteBuffer(resources.instances);
		gl.deleteVertexArray(resources.vertexArray);
		gl.deleteProgram(resources.program);
		// iOS is slow to free a removed canvas, and runs out if a few pile up
		this.canvas.width = 0;
		this.canvas.height = 0;
	}

	/**
	 * Sends the pieces that are on screen, topmost first so the GPU can skip
	 * what they cover, followed by the ones that are flashing.
	 */
	private collect(
		groups: TRenderGroup[],
		{ camera, dpr, flashes }: TRenderView,
	) {
		const { gl, canvas, cuts } = this;
		const { cols } = cuts.grid;
		const { w, h } = cellSize(cuts.grid);
		const scale = camera.scale * dpr;
		// A whole cell around each middle leaves room for tabs and shadows
		const left = (-camera.x * dpr) / scale - w;
		const top = (-camera.y * dpr) / scale - h;
		const right = left + canvas.width / scale + w * 2;
		const bottom = top + canvas.height / scale + h * 2;
		const floats = this.instanceFloats;
		const ints = this.instanceInts;
		const capacity = floats.length / INSTANCE_FIELDS;

		let total = 0;
		const add = (
			{ pieces, x, y, lift }: TRenderGroup,
			place: number,
			flash: number,
		) => {
			for (const piece of pieces) {
				const middleX = ((piece % cols) + 0.5) * w + x;
				const middleY = (Math.floor(piece / cols) + 0.5) * h + y;
				if (middleX < left || middleX > right) continue;
				if (middleY < top || middleY > bottom) continue;
				if (total === capacity) return;
				const at = total * INSTANCE_FIELDS;
				ints[at] = piece;
				floats[at + 1] = x;
				floats[at + 2] = y;
				floats[at + 3] = lift;
				floats[at + 4] = place;
				floats[at + 5] = flash;
				total++;
			}
		};
		// Lifted ones come first, as only they have shadows
		for (let i = groups.length - 1; i >= 0; i--) {
			if (groups[i].lift) add(groups[i], i + 1, 0);
		}
		const lifted = total;
		for (let i = groups.length - 1; i >= 0; i--) {
			if (!groups[i].lift) add(groups[i], i + 1, 0);
		}
		const visible = total;
		for (const { pieces, x, y, alpha } of flashes) {
			add({ pieces, x, y, lift: 0 }, 0, alpha);
		}

		// Replaces the buffer, so there's no waiting if the GPU still reads the old one
		gl.bufferData(
			gl.ARRAY_BUFFER,
			floats,
			gl.DYNAMIC_DRAW,
			0,
			total * INSTANCE_FIELDS,
		);
		return { visible, lifted, flashing: total - visible };
	}

	/** Makes the next draw begin at the given instance. */
	private pointAtInstance(first: number) {
		const { gl } = this;
		const from = first * INSTANCE_BYTES;
		gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, INSTANCE_BYTES, from);
		gl.vertexAttribPointer(1, 4, gl.FLOAT, false, INSTANCE_BYTES, from + 4);
		gl.vertexAttribPointer(2, 1, gl.FLOAT, false, INSTANCE_BYTES, from + 20);
	}

	private drawInstances(corners: number, count: number) {
		const { gl, counts } = this;
		gl.drawArraysInstanced(gl.TRIANGLES, 0, corners, count);
		counts.drawCalls++;
		counts.triangles += (corners / 3) * count;
	}

	private drawTray(
		view: TRenderView,
		{ rect, bar, color, isTarget }: TRenderTray,
	) {
		const [r, g, b] = color;
		const border = (isTarget ? TARGET_BORDER_PX : BORDER_PX) * view.dpr;
		const height = bar / view.camera.scale;
		this.fillRect(
			view,
			{ ...rect, y: rect.y - height, height: rect.height + height },
			border,
			color,
		);
		// This replaces what's there rather than tinting it, so nothing on the
		// board shows through
		this.fillRect(view, rect, 0, [r, g, b, isTarget ? 0.4 : 0.12]);
		this.drawGrip(view, rect, color);
	}

	/** An L in the bottom right corner, if the tray is big enough to show it. */
	private drawGrip(view: TRenderView, rect: TRect, color: TColor) {
		const { scale } = view.camera;
		const { length, thickness, inset } = GRIP;
		const room = (length + inset) * 3;
		if (rect.width * scale < room || rect.height * scale < room) return;
		const right = rect.x + rect.width - inset / scale;
		const bottom = rect.y + rect.height - inset / scale;
		const long = length / scale;
		const thick = thickness / scale;
		this.fillRect(
			view,
			{ x: right - long, y: bottom - thick, width: long, height: thick },
			0,
			color,
		);
		this.fillRect(
			view,
			{ x: right - thick, y: bottom - long, width: thick, height: long },
			0,
			color,
		);
	}

	/** Fills an area of the table, grown by `margin` canvas pixels. */
	private fillRect(
		{ camera, dpr }: TRenderView,
		{ x, y, width, height }: TRect,
		margin: number,
		[r, g, b, a]: TColor,
	) {
		const { gl } = this;
		this.counts.fills++;
		const canvas = this.canvas;
		const scale = camera.scale * dpr;
		const fromLeft = camera.x * dpr + x * scale;
		const fromTop = camera.y * dpr + y * scale;
		const left = Math.round(fromLeft - margin);
		const top = Math.round(fromTop - margin);
		const right = Math.round(fromLeft + width * scale + margin);
		const bottom = Math.round(fromTop + height * scale + margin);
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(left, canvas.height - bottom, right - left, bottom - top);
		gl.clearColor(r * a, g * a, b * a, a);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.disable(gl.SCISSOR_TEST);
	}

	private uploadPicture(source: TexImageSource) {
		const { gl } = this;
		gl.activeTexture(gl.TEXTURE0);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
		gl.generateMipmap(gl.TEXTURE_2D);
	}

	private createResources(): TResources {
		const { gl } = this;
		const program = gl.createProgram();
		for (const [type, source] of [
			[gl.VERTEX_SHADER, VERTEX_SHADER],
			[gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
		] as const) {
			const shader = gl.createShader(type);
			if (!shader) continue;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (
			!gl.getProgramParameter(program, gl.LINK_STATUS) &&
			!gl.isContextLost()
		) {
			throw new Error(`Shader error: ${gl.getProgramInfoLog(program)}`);
		}
		// biome-ignore lint/correctness/useHookAtTopLevel: WebGL's, not a React hook
		gl.useProgram(program);
		const uniforms = Object.fromEntries(
			UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
		) as TResources["uniforms"];
		gl.uniform1i(uniforms.uPicture, 0);
		gl.uniform1i(uniforms.uOutlines, 1);
		gl.uniform1i(uniforms.uFaces, 2);

		const texture = (unit: number, min: number, mag: number) => {
			const created = gl.createTexture();
			gl.activeTexture(unit);
			gl.bindTexture(gl.TEXTURE_2D, created);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			return created;
		};
		// Rows of bytes aren't padded
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		const shapes = this.shapes.map((level) => {
			const { rows, perRow } = level;
			const outlines = texture(gl.TEXTURE1, gl.NEAREST, gl.NEAREST);
			const pointsWide = perRow * level.points;
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16I, pointsWide, rows);
			gl.texSubImage2D(
				gl.TEXTURE_2D,
				0,
				0,
				0,
				pointsWide,
				rows,
				gl.RG_INTEGER,
				gl.SHORT,
				level.outlines,
			);
			const faces = texture(gl.TEXTURE2, gl.NEAREST, gl.NEAREST);
			const cornersWide = perRow * level.corners;
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, cornersWide, rows);
			gl.texSubImage2D(
				gl.TEXTURE_2D,
				0,
				0,
				0,
				cornersWide,
				rows,
				gl.RED_INTEGER,
				gl.UNSIGNED_BYTE,
				level.faces,
			);
			return { outlines, faces };
		});
		// Stays bound, as nothing else uses this unit
		const picture = texture(gl.TEXTURE0, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
		this.uploadPicture(this.picture);

		const vertexArray = gl.createVertexArray();
		gl.bindVertexArray(vertexArray);
		const instances = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, instances);
		for (const attribute of [0, 1, 2]) {
			gl.enableVertexAttribArray(attribute);
			gl.vertexAttribDivisor(attribute, 1);
		}
		this.pointAtInstance(0);

		gl.depthFunc(gl.LEQUAL);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		return { program, uniforms, shapes, vertexArray, instances, picture };
	}
}
