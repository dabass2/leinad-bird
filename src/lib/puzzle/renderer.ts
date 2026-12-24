import {
	bevelWidth,
	buildMesh,
	INSET_RANGE,
	type TPuzzleMesh,
	VERTEX_STRIDE,
} from "./mesh";
import { cellSize, type TCuts } from "./shapes";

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

export interface TRenderView {
	camera: TCamera;
	dpr: number;
	board: TColor;
	line: TColor;
	accent: TColor;
	/** Outlines to draw on top */
	flashes: { pieces: number[]; alpha: number }[];
}

const VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec3 aEdge; // inset x and y, shade
layout(location = 2) in uint aPiece;
uniform highp sampler2D uPieces; // per piece: x, y, lift, place in the pile; flash
uniform vec2 uGrid;
uniform float uInset;
uniform float uShadow; // 1 to draw shadows
uniform vec4 uFlash; // transparent unless drawing flashes
uniform vec3 uCamera; // x, y, scale; in canvas pixels
uniform vec2 uCanvas;
out vec2 vUv;
out float vShade;
flat out float vFlash;

void main() {
	vec4 piece = texelFetch(uPieces, ivec2(int(aPiece), 0), 0);
	vFlash = texelFetch(uPieces, ivec2(int(aPiece), 1), 0).x;
	bool isHidden = piece.w == 0.0
		|| (uShadow > 0.0 && piece.z == 0.0)
		|| (uFlash.a > 0.0 && vFlash == 0.0);
	if (isHidden) {
		// Off screen, so the GPU drops it
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		return;
	}
	vShade = aEdge.z;
	vUv = (aPosition + aEdge.xy * uInset) / uGrid;
	vec2 world = aPosition + aEdge.xy * uInset + piece.xy;
	world += uShadow * piece.z * vec2(0.6, 1.0);
	vec2 at = (world * uCamera.z + uCamera.xy) / uCanvas;
	// Shadows go just below their own piece, but above everything under it
	float height = (piece.w - uShadow * 0.5) / float(textureSize(uPieces, 0).x + 1);
	gl_Position = vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 1.0 - height * 2.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
in float vShade;
flat in float vFlash;
uniform sampler2D uPicture;
uniform float uShadow;
uniform vec4 uFlash;
out vec4 color;

void main() {
	// Slightly sharper than the default choice of mipmap
	vec3 picture = texture(uPicture, vUv, -0.5).rgb;
	float bevel = min(1.0, abs(vShade) * 1.5) * 0.38;
	picture = mix(picture, vec3(vShade > 0.0 ? 1.0 : 0.0), bevel);
	color = mix(vec4(picture, 1.0), vec4(0.0, 0.0, 0.0, 0.3), uShadow);
	if (uFlash.a > 0.0) color = vec4(uFlash.rgb, 1.0) * uFlash.a * vFlash;
}`;

const UNIFORMS = [
	"uPieces",
	"uGrid",
	"uInset",
	"uCamera",
	"uCanvas",
	"uPicture",
	"uFlash",
	"uShadow",
] as const;

const FLASH_WIDTH_PX = 3;
const BORDER_PX = 2;
/** Below this, smooth shapes are cheap enough to use at any size */
const MANY_PIECES = 200;
/** Up to this size on screen, rough shapes look the same as smooth ones */
const ROUGH_CELL_PX = 50;

/** Everything that lives on the GPU, and is gone if the context is lost. */
interface TResources {
	program: WebGLProgram;
	uniforms: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
	/** One per mesh */
	shapes: {
		vertexArray: WebGLVertexArrayObject;
		vertices: WebGLBuffer;
		indices: WebGLBuffer;
	}[];
	pieces: WebGLTexture;
	picture: WebGLTexture;
}

/**
 * Draws the puzzle with WebGL. Pieces are triangles the GPU keeps, so every
 * frame is drawn from scratch at full sharpness, whatever the zoom: only the
 * position of each piece is sent again. The shapes must never be: with a
 * thousand pieces they're megabytes, and the GPU stalls if it's still using them.
 */
export class PuzzleRenderer {
	private readonly gl: WebGL2RenderingContext;
	/** Rough shapes for when pieces are tiny on screen, and smooth ones */
	private readonly meshes: TPuzzleMesh[];
	private readonly bevel: number;
	/** Two rows of four numbers per piece, matching `uPieces` */
	private readonly pieceData: Float32Array;
	private readonly abort = new AbortController();
	private resources: TResources;
	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly cuts: TCuts,
		/** Kept, as it has to be sent again if the context is lost */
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
		const count = cuts.grid.cols * cuts.grid.rows;
		const levels = count > MANY_PIECES ? [4, 10] : [16];
		this.meshes = levels.map((steps) => buildMesh(cuts, steps));
		this.bevel = bevelWidth(cuts);
		this.pieceData = new Float32Array(count * 8);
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

	/** Draws the given groups, from bottom to top, and no other pieces. */
	render(groups: TRenderGroup[], view: TRenderView) {
		const { gl } = this;
		const canvas = this.canvas;
		const cuts = this.cuts;
		if (gl.isContextLost()) return;
		const { uniforms } = this.resources;
		const { camera, dpr } = view;
		const scale = camera.scale * dpr;

		this.updatePieces(groups, view.flashes);

		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		this.fillBoard(view, BORDER_PX * dpr, view.line);
		this.fillBoard(view, 0, view.board);

		gl.uniform2f(uniforms.uCanvas, canvas.width, canvas.height);
		gl.uniform3f(uniforms.uCamera, camera.x * dpr, camera.y * dpr, scale);
		gl.uniform2f(uniforms.uGrid, cuts.grid.width, cuts.grid.height);
		gl.uniform1f(uniforms.uInset, this.bevel * INSET_RANGE);
		gl.uniform4f(uniforms.uFlash, 0, 0, 0, 0);
		// Comparing depths sorts out what's on top, so the drawing order is fixed
		const cellPixels = cellSize(cuts.grid).min * scale;
		const level = cellPixels > ROUGH_CELL_PX ? this.meshes.length - 1 : 0;
		const { indices, faceCount } = this.meshes[level];
		gl.bindVertexArray(this.resources.shapes[level].vertexArray);
		gl.uniform1f(uniforms.uShadow, 0);
		gl.enable(gl.DEPTH_TEST);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
		gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);
		// Then darken whatever ended up visible beneath each shadow
		gl.uniform1f(uniforms.uShadow, 1);
		gl.depthMask(false);
		gl.enable(gl.BLEND);
		gl.drawElements(gl.TRIANGLES, faceCount, gl.UNSIGNED_INT, 0);
		gl.disable(gl.DEPTH_TEST);
		// Clearing the depths needs this on
		gl.depthMask(true);

		if (!view.flashes.length) return;
		const inset = (FLASH_WIDTH_PX * dpr) / scale;
		gl.uniform1f(uniforms.uShadow, 0);
		gl.uniform1f(uniforms.uInset, inset * INSET_RANGE);
		gl.uniform4f(uniforms.uFlash, ...view.accent);
		gl.drawElements(
			gl.TRIANGLES,
			indices.length - faceCount,
			gl.UNSIGNED_INT,
			faceCount * indices.BYTES_PER_ELEMENT,
		);
	}

	dispose() {
		this.abort.abort();
		const { gl } = this;
		const resources = this.resources;
		gl.deleteTexture(resources.picture);
		gl.deleteTexture(resources.pieces);
		for (const { vertexArray, vertices, indices } of resources.shapes) {
			gl.deleteBuffer(vertices);
			gl.deleteBuffer(indices);
			gl.deleteVertexArray(vertexArray);
		}
		gl.deleteProgram(resources.program);
	}

	/** Sends where every piece is. Pieces that aren't in a group are hidden. */
	private updatePieces(
		groups: TRenderGroup[],
		flashes: TRenderView["flashes"],
	) {
		const { gl } = this;
		const data = this.pieceData.fill(0);
		const count = data.length / 8;
		groups.forEach(({ pieces, x, y, lift }, i) => {
			for (const piece of pieces) {
				data[piece * 4] = x;
				data[piece * 4 + 1] = y;
				data[piece * 4 + 2] = lift;
				data[piece * 4 + 3] = i + 1;
			}
		});
		for (const { pieces, alpha } of flashes) {
			for (const piece of pieces) data[(count + piece) * 4] = alpha;
		}
		gl.activeTexture(gl.TEXTURE1);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, count, 2, gl.RGBA, gl.FLOAT, data);
	}

	/** Fills the board's rectangle, grown by `margin` canvas pixels. */
	private fillBoard(
		{ camera, dpr }: TRenderView,
		margin: number,
		[r, g, b, a]: TColor,
	) {
		const { gl } = this;
		const canvas = this.canvas;
		const cuts = this.cuts;
		const { width, height } = cuts.grid;
		const left = Math.round(camera.x * dpr - margin);
		const top = Math.round(camera.y * dpr - margin);
		const scale = camera.scale * dpr;
		const right = Math.round(camera.x * dpr + width * scale + margin);
		const bottom = Math.round(camera.y * dpr + height * scale + margin);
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
		gl.uniform1i(uniforms.uPieces, 1);

		const shapes = this.meshes.map((mesh) => {
			const vertexArray = gl.createVertexArray();
			gl.bindVertexArray(vertexArray);
			const vertices = gl.createBuffer();
			gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
			gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 2, gl.FLOAT, false, VERTEX_STRIDE, 0);
			gl.enableVertexAttribArray(1);
			gl.vertexAttribPointer(1, 3, gl.BYTE, true, VERTEX_STRIDE, 8);
			gl.enableVertexAttribArray(2);
			gl.vertexAttribIPointer(2, 1, gl.UNSIGNED_INT, VERTEX_STRIDE, 12);
			const indices = gl.createBuffer();
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
			gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
			return { vertexArray, vertices, indices };
		});

		// These stay bound, as nothing else uses this context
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
		const pieces = texture(gl.TEXTURE1, gl.NEAREST, gl.NEAREST);
		const count = this.pieceData.length / 8;
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, count, 2);
		const picture = texture(gl.TEXTURE0, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
		this.uploadPicture(this.picture);

		gl.depthFunc(gl.LEQUAL);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		return {
			program,
			uniforms,
			shapes,
			pieces,
			picture,
		};
	}
}
