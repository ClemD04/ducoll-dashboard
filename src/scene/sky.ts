import * as T from "three";

/** Couleur de l'horizon : le ciel et la brume s'y rejoignent. */
export const HORIZON = "#cddbe6";

/** Direction vers le soleil dans le repère du plan. Azimut compté depuis le côté des petits x, vers le fond. */
const toward = (azimuth: number, height: number) => {
  const a = T.MathUtils.degToRad(azimuth), h = T.MathUtils.degToRad(height);
  return new T.Vector3(-Math.cos(a) * Math.cos(h), Math.sin(h), -Math.sin(a) * Math.cos(h));
};
/** Le disque est bas, pour entrer dans les vues. La lumière vient du même côté mais de plus haut, sinon les ombres couvrent tout. */
const DISC = toward(20, 8.5), LIGHT_HEIGHT = 36, LIGHT_SIDE = 14;
export const LIGHT = toward(LIGHT_SIDE, LIGHT_HEIGHT);
/** Décalage au sol de l'ombre, par mètre de hauteur. */
export const SHADOW: [number, number] = [-LIGHT.x / LIGHT.y, LIGHT.z / LIGHT.y];

const vertexShader = `varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const fragmentShader = `
uniform vec3 sun; uniform vec3 horizon; uniform float time; varying vec3 dir;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(dir); float up = max(d.y, 0.0), near = max(dot(d, sun), 0.0);
  vec3 c = mix(horizon, vec3(0.50, 0.70, 0.90), smoothstep(0.0, 0.22, up)); c = mix(c, vec3(0.20, 0.44, 0.75), smoothstep(0.15, 0.85, up));
  // lumière chaude autour du soleil, plus marquée près de l'horizon
  c = mix(c, vec3(1.0, 0.90, 0.72), 0.55 * pow(near, 14.0) * smoothstep(-0.02, 0.06, d.y)); c = mix(c, vec3(1.0, 0.95, 0.82), 0.65 * pow(near, 180.0));
  // nuages projetés sur un plan : ils se resserrent au loin
  vec2 p = d.xz / (up + 0.12) * 1.1 + vec2(time * 0.004, 0.0); float m = fbm(p + 4.0);
  float cloud = smoothstep(0.50, 0.78, m) * smoothstep(0.02, 0.16, d.y);
  vec3 lit = mix(vec3(0.80, 0.85, 0.91), vec3(1.0), smoothstep(0.02, -0.10, fbm(p + 4.0 + normalize(sun.xz) * 0.16) - m));
  c = mix(c, mix(lit, vec3(1.0, 0.95, 0.86), pow(near, 10.0) * 0.6), cloud * 0.85);
  c = mix(c, vec3(1.0, 0.995, 0.95), smoothstep(0.99925, 0.99955, dot(d, sun)) * (1.0 - cloud * 0.5));
  gl_FragColor = vec4(c, 1.0);
}`;

export function sky() {
  const h = new T.Color(HORIZON).getRGB({ r: 0, g: 0, b: 0 }, T.SRGBColorSpace), uniforms = { sun: { value: DISC }, time: { value: 0 }, horizon: { value: new T.Vector3(h.r, h.g, h.b) } };
  // les couleurs sont déjà celles de l'écran : pas de correction de ton
  const mesh = new T.Mesh(new T.SphereGeometry(1500, 32, 20), new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: T.BackSide, depthWrite: false, toneMapped: false }));
  mesh.renderOrder = -1; mesh.frustumCulled = false;
  return { mesh, update: (t: number) => { uniforms.time.value = t; }, dispose: () => { mesh.geometry.dispose(); mesh.material.dispose(); } };
}
