// Snow that settles on upward-facing surfaces: one shared uniform, patched into any standard material.
import * as THREE from 'three';

export const snowUniform = { value: 0 };

/** Adds snow that settles on upward-facing surfaces (shared uniform). `bias` lets it lie on steeper slopes (thatch).
 *  `cover` caps how much snow lies (fields: thin, so they still read); `rows` makes it lie only in the dark rows of
 *  the material's map (a field's furrows), leaving the ridges showing through. */
export function withSnow<T extends THREE.MeshStandardMaterial>(m: T, bias = 0, opt: { cover?: number; rows?: boolean } = {}): T {
  const b = bias.toFixed(2), cover = (opt.cover ?? 1).toFixed(2), rows = !!opt.rows;
  m.customProgramCacheKey = () => `snow${b}_${cover}_${rows}`; // the shader text differs by these, so don't share programs across them
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = snowUniform;
    shader.vertexShader = 'varying float vSnowUp;\nvarying vec2 vSnowXZ;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 snowN = objectNormal;
        vec4 snowWP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          snowN = mat3(instanceMatrix) * snowN;
          snowWP = instanceMatrix * snowWP;
        #endif
        vSnowUp = normalize(mat3(modelMatrix) * snowN).y + ${b};
        vSnowXZ = (modelMatrix * snowWP).xz;`);
    shader.fragmentShader = `uniform float uSnow;
      varying float vSnowUp;
      varying vec2 vSnowXZ;
      float snowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float snowNoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x),
                   mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1, 1)), f.x), f.y);
      }\n` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float snowN = snowNoise(vSnowXZ * 0.35) * 0.65 + snowNoise(vSnowXZ * 1.7) * 0.35;
        float snowFacing = smoothstep(0.3, 0.9, vSnowUp);
        float snowCover = smoothstep(0.0, 0.15, snowFacing * (0.6 + snowN * 0.5) - (1.0 - uSnow)) * step(0.01, uSnow);
        snowCover *= ${cover};
        ${rows ? '\n#ifdef USE_MAP\n        snowCover *= mix(0.1, 1.0, step(0.85, texture2D(map, vMapUv).r));\n#endif\n' : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), snowCover);`);
  };
  return m;
}
