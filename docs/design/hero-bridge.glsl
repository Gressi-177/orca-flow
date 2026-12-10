/** @resolution */
uniform vec2 u_resolution;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution;
  vec2 topUv = vec2(uv.x, 1.0 - uv.y);

  vec3 cCore = vec3(1.0, 0.30, 0.06);
  vec3 cGlow = vec3(1.0, 0.49, 0.22);
  vec3 cDeep = vec3(0.72, 0.14, 0.02);

  float dGlow = length((topUv - vec2(0.5, 0.18)) * vec2(0.95, 1.45));
  vec3 col = mix(cGlow, cCore, smoothstep(0.0, 0.68, dGlow));
  col = mix(col, cDeep, smoothstep(0.58, 1.15, topUv.y));

  vec2 cell = floor(gl_FragCoord.xy / 28.0);
  vec2 fcell = fract(gl_FragCoord.xy / 28.0);
  float rnd = hash21(cell);
  float edgeMask = smoothstep(0.18, 0.55, abs(topUv.x - 0.5) * 1.35 + topUv.y * 0.32);
  float pixelOn = step(0.84, rnd) * step(0.12, fcell.x) * step(0.12, fcell.y) * step(fcell.x, 0.88) * step(fcell.y, 0.88);
  col += vec3(1.0, 0.72, 0.52) * pixelOn * 0.11 * edgeMask;

  float beam1 = exp(-pow((topUv.y - 0.28 + (topUv.x - 0.5) * 0.18) * 7.0, 2.0));
  col += vec3(1.0, 0.58, 0.30) * beam1 * 0.16;

  gl_FragColor = vec4(col, 1.0);
}