// Flat, unlit colour with an optional face decal and corner glint.
// Expects position, normal and uv, plus the usual model-view, projection and normal matrices.
uniform vec3 uGlintCentre;
uniform vec3 uGlintRadius;
uniform bool uGlintCurved;
varying vec2 vUv;
varying vec3 vGlintPoint;
varying vec2 vGlintShift;
varying vec3 vViewNormal;

void main() {
  vUv = uv;
  vec3 local = (position - uGlintCentre) / uGlintRadius;
  vGlintPoint = uGlintCurved ? normalMatrix * local : local;
  // The glint slides a little against the part as the head turns, as if lit from above left.
  vec3 light = normalize(normalize(vec3(-0.6, 0.8, 0.7)) + vec3(0.0, 0.0, 1.0));
  vGlintShift = 0.09 * (light * mat3(modelViewMatrix)).xy;
  vViewNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
