import { wrapEffect } from '@react-three/postprocessing';
import { Effect } from 'postprocessing';
import { SRGBColorSpace } from 'three';

/**
 * Final contrast and saturation, worked out on display values and clamped at every step. The stock effects let deep
 * shadows fall below zero; the pow() that follows then has no valid result, which some graphics cards draw as white.
 */
const fragment = /* glsl */ `
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 i = clamp(inputColor.rgb, 0.0, 1.0);
  vec3 c = clamp(max((i - 0.515) / 0.84 + 0.5, i * 0.42), 0.0, 1.0); // the second term keeps folds visible in black cloth
  float grey = (c.r + c.g + c.b) / 3.0;
  outputColor = vec4(clamp(mix(vec3(grey), c, 1.135), 0.0, 1.0), inputColor.a);
}`;
class GradeEffect extends Effect {
  constructor() { super('GradeEffect', fragment); (this as unknown as { inputColorSpace: string }).inputColorSpace = SRGBColorSpace; }
}
export const Grade = wrapEffect(GradeEffect);
