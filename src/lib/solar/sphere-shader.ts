import {
	MeshGeometry,
	Shader,
	type Texture,
	type TextureShader,
	UniformGroup,
} from "pixi.js";
import type { TMat3 } from "./scene";

// A unit quad (-1..1) that each body's Mesh positions and scales to its
// projected center and radius on screen.
export const SPHERE_QUAD = new MeshGeometry({
	positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
	uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
	indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
});

const vertex = /* glsl */ `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

void main() {
	mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
	gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
	vUV = aUV;
}
`;

// Ray-casts a sphere inside the quad: rebuilds the surface normal from the
// pixel's position, rotates it into the body's own frame, and samples the
// equirectangular texture with p5's sphere() UV layout. Unlit, like the p5
// version (which never set up lights).
const fragment = /* glsl */ `
in vec2 vUV;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform mat3 uRotation;
uniform vec3 uTint;
uniform float uEdge;

const float PI = 3.14159265;

void main() {
	vec2 p = vUV * 2.0 - 1.0;
	float r2 = dot(p, p);
	if (r2 > 1.0) discard;

	vec3 n = uRotation * vec3(p, sqrt(1.0 - r2));
	float u = fract(atan(n.x, n.z) / (2.0 * PI));
	float v = asin(clamp(n.y, -1.0, 1.0)) / PI + 0.5;
	vec4 color = texture(uTexture, vec2(u, v)) * vec4(uTint, 1.0);

	float alpha = 1.0 - smoothstep(1.0 - uEdge, 1.0, sqrt(r2));
	finalColor = color * alpha;
}
`;

export interface TSphereShader {
	shader: TextureShader;
	/**
	 * Updates the per-frame uniforms. `viewFromBody` is camera-from-body; the
	 * shader needs its inverse (the transpose), and GLSL reads a row-major
	 * array as the transpose, so it's uploaded as-is.
	 */
	update: (viewFromBody: TMat3, radiusPx: number) => void;
}

export function createSphereShader(
	texture: Texture,
	tint: [number, number, number] = [1, 1, 1],
): TSphereShader {
	const rotation = new Float32Array(9);
	const uniforms = new UniformGroup({
		uRotation: { value: rotation, type: "mat3x3<f32>" },
		uTint: { value: new Float32Array(tint), type: "vec3<f32>" },
		uEdge: { value: 0.05, type: "f32" },
	});
	// Mesh keeps `shader.texture` in sync with `mesh.texture`; it isn't sampled.
	const shader: TextureShader = Object.assign(
		Shader.from({
			gl: { vertex, fragment },
			resources: { uTexture: texture.source, sphereUniforms: uniforms },
		}),
		{ texture },
	);
	return {
		shader,
		update: (viewFromBody, radiusPx) => {
			rotation.set(viewFromBody);
			// ~1.5px of antialiasing on the rim.
			uniforms.uniforms.uEdge = Math.min(1, 1.5 / Math.max(radiusPx, 1));
			uniforms.update();
		},
	};
}
