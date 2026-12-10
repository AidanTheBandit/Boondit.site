// Inverted hull. Draw a copy of the mesh with back faces only, pushed out along smooth normals.
// uWidth is in view units, so multiply the head-unit width by the object's world scale.
uniform float uWidth;

void main() {
  vec4 view = modelViewMatrix * vec4(position, 1.0);
  view.xyz += normalize(normalMatrix * normal) * uWidth;
  gl_Position = projectionMatrix * view;
}
