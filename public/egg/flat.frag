// All colours are sRGB values and are written out as they are. No lighting, no shading.
uniform vec3 uColor;
uniform float uOpacity;
uniform sampler2D uDecal;
uniform bool uHasDecal;
uniform bool uInkOnly;
uniform vec3 uInk;
uniform bool uGlintCurved;
uniform int uGlintCount;
uniform int uGlintMode;
uniform vec4 uGlintA;
uniform vec4 uGlintB;
uniform vec2 uGlintSize;
varying vec2 vUv;
varying vec3 vGlintPoint;
varying vec2 vGlintShift;
varying vec3 vViewNormal;

// A short streak along the axis plus a dot past its end. Hard edged. Never smaller than about a pixel.
float glint(vec2 p, vec2 axis, float size) {
  vec2 a = normalize(axis);
  vec2 q = vec2(dot(p, a), dot(p, vec2(-a.y, a.x)));
  size = max(size, 1.2 * length(fwidth(p)));
  float streak = length(vec2(max(abs(q.x) - size, 0.0), q.y)) - size * 0.26;
  float r = size * 0.28;
  float dotMark = length(q - vec2(size * 2.2, -r)) - r;
  return step(min(streak, dotMark), 0.0);
}

void main() {
  vec3 colour = uColor;
  if (uHasDecal) {
    vec4 decal = texture2D(uDecal, vUv);
    colour = mix(colour, uInkOnly ? uInk : decal.rgb, decal.a);
  }
  vec3 s = uGlintCurved ? normalize(vGlintPoint) : vGlintPoint;
  vec2 p = s.xy - vGlintShift;
  float mark = 0.0;
  if (uGlintCount > 0) mark = glint(p - uGlintA.xy, uGlintA.zw, uGlintSize.x);
  if (uGlintCount > 1) mark = max(mark, glint(p - uGlintB.xy, uGlintB.zw, uGlintSize.y));
  if (uGlintMode == 2) {
    // A bubble: a dark rim at the silhouette, clear inside, with its glints.
    if (abs(vViewNormal.z) <= 0.27) colour = vec3(0.095);
    else if (mark > 0.5) colour = vec3(1.0);
    else discard;
  } else if (mark > 0.5 && (uGlintMode == 1 || s.z > 0.0)) {
    colour = vec3(1.0);
  }
  gl_FragColor = vec4(colour, uOpacity);
}
