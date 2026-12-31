import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/**
 * Polished-stone reflections for eye-level views. The scene is drawn once more, mirrored in the floor, at reduced size,
 * then read back blurred. It is skipped from above, where a honed floor barely reflects.
 */
export const reflect = { enabled: true };
export function Reflections({ material }: { material: THREE.MeshStandardMaterial }) {
  const { gl, scene, camera, size } = useThree();
  const s = useMemo(() => ({ rt: new THREE.WebGLRenderTarget(768, 432, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 0 }), cam: new THREE.PerspectiveCamera(), clip: new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02), amount: { value: 0 }, map: { value: null as THREE.Texture | null }, vp: { value: new THREE.Matrix4() } }), []);
  useEffect(() => {
    s.map.value = s.rt.texture;
    material.onBeforeCompile = (sh, r) => {
      THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(material, sh, r); sh.uniforms.uRef = s.map; sh.uniforms.uAmt = s.amount; sh.uniforms.uVP = s.vp;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRef; uniform float uAmt; uniform mat4 uVP;')
        .replace('#include <opaque_fragment>', `if (uAmt > .001) { vec4 q = uVP * vec4(expoP, 1.); vec2 uv = q.xy / q.w * .5 + .5; uv += (vec4(normal, 0.) * viewMatrix).xz * .05; float cosv = clamp(dot(normalize(vViewPosition), vec3(vec4(0., 1., 0., 0.) * transpose(viewMatrix))), 0., 1.); float f = .035 + .60 * pow(1. - cosv, 4.);
          float lod = 1.2 + roughnessFactor * 5.; vec3 c = textureLod(uRef, uv, lod).rgb * .5 + textureLod(uRef, uv + vec2(.004, .011), lod + .8).rgb * .25 + textureLod(uRef, uv - vec2(.004, .011), lod + .8).rgb * .25; outgoingLight = mix(outgoingLight, c, clamp(f * uAmt * (1. - roughnessFactor * .8), 0., .75)); }\n#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => 'plaza-reflect'; material.needsUpdate = true; return () => s.rt.dispose();
  }, [material, s]);
  useFrame(() => {
    const on = reflect.enabled && camera.position.y < 7.5 && camera.position.y > 0.1; s.amount.value = on ? 1 : 0; if (!on) return;
    const w = Math.min(960, Math.round(size.width * 0.6)), h = Math.max(2, Math.round((w * size.height) / size.width)); if (s.rt.width !== w || s.rt.height !== h) s.rt.setSize(w, h);
    const c = camera as THREE.PerspectiveCamera, m = s.cam; m.copy(c, false); c.updateMatrixWorld();
    // Mirror the camera through y = 0.
    const p = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), d = new THREE.Vector3(); c.getWorldDirection(d); m.position.set(p.x, -p.y, p.z); m.up.set(0, 1, 0); m.lookAt(p.x + d.x, -p.y - d.y, p.z + d.z); m.updateMatrixWorld(); m.projectionMatrix.copy(c.projectionMatrix); s.vp.value.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse);
    const planes = gl.clippingPlanes, au = gl.shadowMap.autoUpdate, nu = gl.shadowMap.needsUpdate, tm = gl.toneMapping, rt = gl.getRenderTarget(), vis = material.visible; material.visible = false; s.amount.value = 0; gl.clippingPlanes = [s.clip]; gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = false; gl.toneMapping = THREE.NoToneMapping;
    gl.setRenderTarget(s.rt); gl.clear(); gl.render(scene, m); gl.setRenderTarget(rt); material.visible = vis; s.amount.value = 1; gl.clippingPlanes = planes; gl.shadowMap.autoUpdate = au; gl.shadowMap.needsUpdate = nu; gl.toneMapping = tm;
  }, 0);
  return null;
}
