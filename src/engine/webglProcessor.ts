import { FogParams, OwnerSignature, ViewMode } from '../types/fogLense';

const VERTEX_SHADER = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * Pass 1: Extract luminance (R), local 3x3 dark-channel minimum (G),
 * and local chroma saturation (B) to estimate atmospheric veil.
 */
const EXTRACT_SHADER = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;

void main() {
  vec3 c = texture2D(u_tex, v_uv).rgb;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));

  float darkMin = min(c.r, min(c.g, c.b));
  // Small local patch minimum for robust dark-channel prior
  vec2 offsets[4];
  offsets[0] = vec2(-u_texel.x * 2.0, 0.0);
  offsets[1] = vec2(u_texel.x * 2.0, 0.0);
  offsets[2] = vec2(0.0, -u_texel.y * 2.0);
  offsets[3] = vec2(0.0, u_texel.y * 2.0);
  for (int i = 0; i < 4; i++) {
    vec3 s = texture2D(u_tex, clamp(v_uv + offsets[i], 0.001, 0.999)).rgb;
    float sm = min(s.r, min(s.g, s.b));
    darkMin = min(darkMin, sm);
  }

  float maxC = max(c.r, max(c.g, c.b));
  float sat = maxC > 0.001 ? (maxC - min(c.r, min(c.g, c.b))) / maxC : 0.0;

  gl_FragColor = vec4(lum, darkMin, sat, 1.0);
}
`;

/**
 * Pass 2 & 3: Separable 9-tap Gaussian blur for illumination mean & haze veil.
 */
const BLUR_SHADER = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_dir;

void main() {
  vec3 sum = vec3(0.0);
  sum += texture2D(u_tex, clamp(v_uv - 4.0 * u_dir, 0.001, 0.999)).rgb * 0.051;
  sum += texture2D(u_tex, clamp(v_uv - 3.0 * u_dir, 0.001, 0.999)).rgb * 0.0918;
  sum += texture2D(u_tex, clamp(v_uv - 2.0 * u_dir, 0.001, 0.999)).rgb * 0.12245;
  sum += texture2D(u_tex, clamp(v_uv - 1.0 * u_dir, 0.001, 0.999)).rgb * 0.1531;
  sum += texture2D(u_tex, clamp(v_uv, 0.001, 0.999)).rgb * 0.1633;
  sum += texture2D(u_tex, clamp(v_uv + 1.0 * u_dir, 0.001, 0.999)).rgb * 0.1531;
  sum += texture2D(u_tex, clamp(v_uv + 2.0 * u_dir, 0.001, 0.999)).rgb * 0.12245;
  sum += texture2D(u_tex, clamp(v_uv + 3.0 * u_dir, 0.001, 0.999)).rgb * 0.0918;
  sum += texture2D(u_tex, clamp(v_uv + 4.0 * u_dir, 0.001, 0.999)).rgb * 0.051;
  gl_FragColor = vec4(sum, 1.0);
}
`;

/**
 * Pass 4: Compute local contrast (mean absolute deviation around blurred luminance).
 */
const MAD_SHADER = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_extract;
uniform sampler2D u_blur;
uniform vec2 u_texel;

void main() {
  float meanLum = texture2D(u_blur, v_uv).r;
  float meanDark = texture2D(u_blur, v_uv).g;
  float mad = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      vec2 uv = clamp(v_uv + vec2(float(x), float(y)) * u_texel * 2.5, 0.001, 0.999);
      float lum = texture2D(u_extract, uv).r;
      mad += abs(lum - meanLum);
    }
  }
  mad /= 9.0;
  gl_FragColor = vec4(meanLum, meanDark, mad, 1.0);
}
`;

/**
 * Pass 5: Final optical enhancement shader combining:
 * - Adaptive Dark Channel Prior dehazing
 * - Local contrast enhancement (MAD-normalized)
 * - Edge-preserving low-light denoise
 * - Night shadow lift (gamma) + exposure
 * - Unsharp masking detail clarity
 * - Sobel road edge / lane highlight overlay
 * - Amber fog-cut tint & saturation recovery
 * - Optional contour/cartoon posterization
 * - Split-screen raw vs. enhanced compare divider
 */
const COMPOSITE_SHADER = `
precision mediump float;
varying vec2 v_uv;

uniform sampler2D u_tex;
uniform sampler2D u_stats;
uniform vec2 u_texel;

uniform float u_dehaze;
uniform float u_veilBias;
uniform float u_localContrast;
uniform float u_exposure;
uniform float u_shadowLift;
uniform float u_sharpness;
uniform float u_laneAssist;
uniform float u_saturation;
uniform float u_amberTint;
uniform float u_denoise;
uniform float u_cartoon;
uniform float u_zoom;
uniform float u_viewMode; // 0 = full, 1 = split, 2 = lens
uniform float u_comparePos;
uniform vec2 u_lensPos; // WebGL coords (origin bottom-left)
uniform float u_lensRadius; // fraction of min(width, height)
uniform vec2 u_resolution;
uniform float u_flipY;
uniform float u_mirrorX;

vec2 transformUv(vec2 uv) {
  vec2 z = (uv - 0.5) / max(u_zoom, 1.0) + 0.5;
  if (u_mirrorX > 0.5) {
    z.x = 1.0 - z.x;
  }
  if (u_flipY > 0.5) {
    z.y = 1.0 - z.y;
  }
  return clamp(z, 0.001, 0.999);
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  // Sample coordinates in texture space (flip/mirror/zoom)
  vec2 uv = transformUv(v_uv);
  vec3 raw = texture2D(u_tex, uv).rgb;

  // For split-screen comparison: left of divider is untouched raw feed
  if (u_viewMode > 0.5 && u_viewMode < 1.5 && v_uv.x < u_comparePos) {
    gl_FragColor = vec4(raw, 1.0);
    return;
  }

  // For draggable optical lens: outside the circle stays raw with soft drop shadow
  float lensDistPx = 0.0;
  float lensRadiusPx = 0.0;
  if (u_viewMode >= 1.5) {
    vec2 deltaPx = (v_uv - u_lensPos) * u_resolution;
    lensDistPx = length(deltaPx);
    lensRadiusPx = u_lensRadius * min(u_resolution.x, u_resolution.y);
    if (lensDistPx > lensRadiusPx) {
      float shadowDist = lensDistPx - lensRadiusPx;
      float shadow = exp(-shadowDist * shadowDist / (2.0 * 16.0 * 16.0)) * 0.28;
      gl_FragColor = vec4(raw * (1.0 - shadow), 1.0);
      return;
    }
  }

  // Stats map was computed in raw unflipped texture coordinates, so sample with raw uv
  vec3 stats = texture2D(u_stats, uv).rgb;
  float localMean = stats.r;
  float darkChannel = stats.g;
  float localMad = max(stats.b, 0.035);

  // Soft edge-preserving denoise (5-tap bilateral-style blend)
  vec3 base = raw;
  if (u_denoise > 0.005) {
    vec3 sum = raw * 2.0;
    float wSum = 2.0;
    vec2 offs[4];
    offs[0] = vec2(-u_texel.x * 1.4, 0.0);
    offs[1] = vec2(u_texel.x * 1.4, 0.0);
    offs[2] = vec2(0.0, -u_texel.y * 1.4);
    offs[3] = vec2(0.0, u_texel.y * 1.4);
    float rangeSigma = mix(0.05, 0.18, u_denoise);
    for (int i = 0; i < 4; i++) {
      vec3 s = texture2D(u_tex, clamp(uv + offs[i], 0.001, 0.999)).rgb;
      float diff = abs(luma(s) - luma(raw));
      float w = exp(-(diff * diff) / (2.0 * rangeSigma * rangeSigma));
      sum += s * w;
      wSum += w;
    }
    vec3 smoothCol = sum / wSum;
    base = mix(raw, smoothCol, u_denoise * 0.78);
  }

  // 1. Dark Channel Prior atmospheric veil removal
  // Estimate airlight tinted gently toward cool fog white
  float airlightBase = mix(0.72, 0.98, u_veilBias);
  vec3 airlight = vec3(airlightBase * 0.96, airlightBase * 0.99, airlightBase * 1.03);
  // Protect deep dark pixels and taillights (high saturation) from clipping
  float maxC = max(base.r, max(base.g, base.b));
  float satRaw = maxC > 0.001 ? (maxC - min(base.r, min(base.g, base.b))) / maxC : 0.0;
  float hazeFactor = clamp(darkChannel / max(airlightBase, 0.25), 0.0, 1.0);
  // Reduce dehaze strength on already-saturated signals (brake lights / signs)
  float omega = clamp(u_dehaze * (1.0 - satRaw * 0.42), 0.0, 0.94);
  float transmission = max(1.0 - omega * hazeFactor, 0.22);
  vec3 color = (base - airlight * (1.0 - transmission)) / transmission;
  color = clamp(color, 0.0, 1.0);

  // 2. Local adaptive contrast normalization using MAD map
  if (u_localContrast > 0.005) {
    float curLum = luma(color);
    // Boost contrast strongly in flat foggy regions, gently in crisp zones
    float gain = clamp(0.16 / localMad, 0.85, 2.35);
    float targetLum = localMean + (curLum - localMean) * mix(1.0, gain, u_localContrast * 0.65);
    // Subtle S-curve separation
    targetLum = mix(targetLum, smoothstep(0.02, 0.98, targetLum), u_localContrast * 0.24);
    float ratio = targetLum / max(curLum, 0.008);
    color = clamp(mix(color, color * clamp(ratio, 0.45, 2.15), u_localContrast * 0.72), 0.0, 1.0);
  }

  // 3. Exposure offset & Night Boost gamma shadow lift
  color = clamp(color + u_exposure, 0.0, 1.0);
  if (abs(u_shadowLift - 1.0) > 0.01) {
    float invGamma = 1.0 / clamp(u_shadowLift, 0.5, 2.5);
    color = pow(max(color, 0.0001), vec3(invGamma));
    // Gentle black-point anchor so night blacks don't wash out into grey
    color = clamp((color - 0.02 * (u_shadowLift - 1.0)) / (1.0 - 0.02 * (u_shadowLift - 1.0)), 0.0, 1.0);
  }

  // 4. Sobel edge gradient (shared by Unsharp Mask, Lane Assist, and Contour mode)
  float lTL = luma(texture2D(u_tex, clamp(uv + vec2(-u_texel.x, u_texel.y), 0.001, 0.999)).rgb);
  float lT  = luma(texture2D(u_tex, clamp(uv + vec2(0.0, u_texel.y), 0.001, 0.999)).rgb);
  float lTR = luma(texture2D(u_tex, clamp(uv + vec2(u_texel.x, u_texel.y), 0.001, 0.999)).rgb);
  float lL  = luma(texture2D(u_tex, clamp(uv + vec2(-u_texel.x, 0.0), 0.001, 0.999)).rgb);
  float lR  = luma(texture2D(u_tex, clamp(uv + vec2(u_texel.x, 0.0), 0.001, 0.999)).rgb);
  float lBL = luma(texture2D(u_tex, clamp(uv + vec2(-u_texel.x, -u_texel.y), 0.001, 0.999)).rgb);
  float lB  = luma(texture2D(u_tex, clamp(uv + vec2(0.0, -u_texel.y), 0.001, 0.999)).rgb);
  float lBR = luma(texture2D(u_tex, clamp(uv + vec2(u_texel.x, -u_texel.y), 0.001, 0.999)).rgb);

  // Unsharp mask sharpening
  if (u_sharpness > 0.005) {
    float avgN = (lT + lB + lL + lR) * 0.25;
    float centerL = luma(raw);
    float detail = clamp(centerL - avgN, -0.25, 0.25);
    color = clamp(color + detail * u_sharpness * 1.45, 0.0, 1.0);
  }

  // Sobel magnitude for Lane Assist and Contour modes
  float gx = -lTL - 2.0 * lL - lBL + lTR + 2.0 * lR + lBR;
  float gy = -lTL - 2.0 * lT - lTR + lBL + 2.0 * lB + lBR;
  float edge = sqrt(gx * gx + gy * gy);

  // 5. Saturation recovery
  float cLum = luma(color);
  color = clamp(mix(vec3(cLum), color, u_saturation), 0.0, 1.0);

  // 6. Optical amber fog-cut tint (reduces harsh blue fog scatter)
  if (u_amberTint > 0.005) {
    vec3 amberFilter = vec3(1.0 + u_amberTint * 0.14, 1.0 + u_amberTint * 0.04, 1.0 - u_amberTint * 0.26);
    color = clamp(color * amberFilter, 0.0, 1.0);
  }

  // 7. Lane Assist amber edge highlighting (weighted toward road lower 70% for clarity)
  if (u_laneAssist > 0.005) {
    // In screen coordinates (flipped check for bottom road region)
    float screenY = u_flipY > 0.5 ? (1.0 - v_uv.y) : v_uv.y;
    float roadMask = smoothstep(0.95, 0.38, screenY);
    float brightBoost = smoothstep(0.28, 0.72, luma(base));
    float laneEdge = smoothstep(0.09, 0.36, edge * (0.65 + brightBoost * 1.25)) * mix(0.28, 1.0, roadMask);
    vec3 laneColor = mix(vec3(0.96, 0.62, 0.04), vec3(1.0, 0.85, 0.32), brightBoost);
    color = mix(color, laneColor, clamp(laneEdge * u_laneAssist * 0.85, 0.0, 0.92));
  }

  // 8. Contour / Cartoon quantization mode
  if (u_cartoon > 0.005) {
    float levels = 6.0;
    vec3 q = floor(color * levels + 0.5) / levels;
    float ink = smoothstep(0.14, 0.34, edge);
    vec3 cartoonCol = mix(q, vec3(0.04, 0.05, 0.07), ink * 0.85);
    color = mix(color, cartoonCol, u_cartoon);
  }

  // Subtle inner optical ring highlight when rendering inside the draggable Fog Lense
  if (u_viewMode >= 1.5 && lensRadiusPx > 0.0) {
    float edgeDist = lensRadiusPx - lensDistPx;
    float innerRim = smoothstep(3.5, 0.5, edgeDist);
    color = mix(color, vec3(0.98, 0.68, 0.12), innerRim * 0.65);
  }

  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

interface FboTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

export class WebGLFogProcessor {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private quadBuffer: WebGLBuffer;

  private extractProg: WebGLProgram;
  private blurProg: WebGLProgram;
  private madProg: WebGLProgram;
  private compositeProg: WebGLProgram;

  private sourceTex: WebGLTexture;
  private extractTarget: FboTarget;
  private blurHTarget: FboTarget;
  private blurVTarget: FboTarget;
  private statsTarget: FboTarget;

  private srcWidth = 0;
  private srcHeight = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', {
      preserveDrawingBuffer: true,
      antialias: false,
      depth: false,
      stencil: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL is not supported on this device or browser.');
    }
    this.gl = gl;

    // Full-screen quad
    const buf = gl.createBuffer();
    if (!buf) throw new Error('Failed to create WebGL buffer.');
    this.quadBuffer = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    this.extractProg = this.createProgram(VERTEX_SHADER, EXTRACT_SHADER);
    this.blurProg = this.createProgram(VERTEX_SHADER, BLUR_SHADER);
    this.madProg = this.createProgram(VERTEX_SHADER, MAD_SHADER);
    this.compositeProg = this.createProgram(VERTEX_SHADER, COMPOSITE_SHADER);

    this.sourceTex = this.createTexture(2, 2);
    this.extractTarget = this.createFbo(160, 90);
    this.blurHTarget = this.createFbo(80, 45);
    this.blurVTarget = this.createFbo(80, 45);
    this.statsTarget = this.createFbo(80, 45);
  }

  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Could not create shader.');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compile error: ${log}`);
    }
    return shader;
  }

  private createProgram(vsSource: string, fsSource: string): WebGLProgram {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vsSource);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSource);
    const prog = gl.createProgram();
    if (!prog) throw new Error('Could not create WebGL program.');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`Program link error: ${log}`);
    }
    return prog;
  }

  private createTexture(width: number, height: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('Could not create texture.');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  private createFbo(width: number, height: number): FboTarget {
    const gl = this.gl;
    const tex = this.createTexture(width, height);
    const fbo = gl.createFramebuffer();
    if (!fbo) throw new Error('Could not create framebuffer.');
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, width, height };
  }

  private resizeFbo(target: FboTarget, width: number, height: number) {
    const w = Math.max(16, Math.round(width));
    const h = Math.max(16, Math.round(height));
    if (target.width === w && target.height === h) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    target.width = w;
    target.height = h;
  }

  private bindQuad(prog: WebGLProgram) {
    const gl = this.gl;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  public render(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    sourceWidth: number,
    sourceHeight: number,
    params: FogParams,
    options: {
      viewMode: ViewMode;
      comparePos: number;
      lensPos: { x: number; y: number };
      lensRadius: number;
      mirrorX?: boolean;
    }
  ) {
    if (this.disposed || sourceWidth <= 0 || sourceHeight <= 0) return;

    const gl = this.gl;

    // Limit internal processing canvas resolution to keep mobile GPUs silky smooth
    const maxDim = 1440;
    const scale = Math.min(1, maxDim / Math.max(sourceWidth, sourceHeight));
    const outW = Math.max(2, Math.round(sourceWidth * scale));
    const outH = Math.max(2, Math.round(sourceHeight * scale));

    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
    }

    if (this.srcWidth !== sourceWidth || this.srcHeight !== sourceHeight) {
      this.srcWidth = sourceWidth;
      this.srcHeight = sourceHeight;
      this.resizeFbo(this.extractTarget, outW / 4, outH / 4);
      this.resizeFbo(this.blurHTarget, outW / 8, outH / 8);
      this.resizeFbo(this.blurVTarget, outW / 8, outH / 8);
      this.resizeFbo(this.statsTarget, outW / 8, outH / 8);
    }

    // Upload current video or image frame
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    // Pass 1: Extract luminance + dark channel haze estimate
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.extractTarget.fbo);
    gl.viewport(0, 0, this.extractTarget.width, this.extractTarget.height);
    this.bindQuad(this.extractProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(gl.getUniformLocation(this.extractProg, 'u_tex'), 0);
    gl.uniform2f(
      gl.getUniformLocation(this.extractProg, 'u_texel'),
      1 / outW,
      1 / outH
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass 2: Horizontal Gaussian blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurHTarget.fbo);
    gl.viewport(0, 0, this.blurHTarget.width, this.blurHTarget.height);
    this.bindQuad(this.blurProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.extractTarget.tex);
    gl.uniform1i(gl.getUniformLocation(this.blurProg, 'u_tex'), 0);
    gl.uniform2f(
      gl.getUniformLocation(this.blurProg, 'u_dir'),
      1.6 / this.blurHTarget.width,
      0
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass 3: Vertical Gaussian blur
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurVTarget.fbo);
    gl.viewport(0, 0, this.blurVTarget.width, this.blurVTarget.height);
    this.bindQuad(this.blurProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.blurHTarget.tex);
    gl.uniform1i(gl.getUniformLocation(this.blurProg, 'u_tex'), 0);
    gl.uniform2f(
      gl.getUniformLocation(this.blurProg, 'u_dir'),
      0,
      1.6 / this.blurVTarget.height
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass 4: Local Contrast (Mean Absolute Deviation)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.statsTarget.fbo);
    gl.viewport(0, 0, this.statsTarget.width, this.statsTarget.height);
    this.bindQuad(this.madProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.extractTarget.tex);
    gl.uniform1i(gl.getUniformLocation(this.madProg, 'u_extract'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.blurVTarget.tex);
    gl.uniform1i(gl.getUniformLocation(this.madProg, 'u_blur'), 1);
    gl.uniform2f(
      gl.getUniformLocation(this.madProg, 'u_texel'),
      1 / this.statsTarget.width,
      1 / this.statsTarget.height
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Pass 5: Final composite render to canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.bindQuad(this.compositeProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'u_tex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.statsTarget.tex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'u_stats'), 1);

    gl.uniform2f(
      gl.getUniformLocation(this.compositeProg, 'u_texel'),
      1 / outW,
      1 / outH
    );

    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_dehaze'), params.dehaze);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_veilBias'), params.veilBias);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_localContrast'), params.localContrast);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_exposure'), params.exposure);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_shadowLift'), params.shadowLift);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_sharpness'), params.sharpness);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_laneAssist'), params.laneAssist);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_saturation'), params.saturation);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_amberTint'), params.amberTint);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_denoise'), params.denoise);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_cartoon'), params.cartoon);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_zoom'), params.zoom);
    const viewModeNum = options.viewMode === 'lens' ? 2.0 : options.viewMode === 'split' ? 1.0 : 0.0;
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_viewMode'), viewModeNum);
    gl.uniform1f(
      gl.getUniformLocation(this.compositeProg, 'u_comparePos'),
      Math.max(0, Math.min(1, options.comparePos))
    );
    // Flip lens Y from DOM top-origin to WebGL bottom-origin
    gl.uniform2f(
      gl.getUniformLocation(this.compositeProg, 'u_lensPos'),
      Math.max(0, Math.min(1, options.lensPos.x)),
      Math.max(0, Math.min(1, 1.0 - options.lensPos.y))
    );
    gl.uniform1f(
      gl.getUniformLocation(this.compositeProg, 'u_lensRadius'),
      Math.max(0.08, Math.min(0.48, options.lensRadius))
    );
    gl.uniform2f(gl.getUniformLocation(this.compositeProg, 'u_resolution'), outW, outH);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'u_flipY'), 0.0);
    gl.uniform1f(
      gl.getUniformLocation(this.compositeProg, 'u_mirrorX'),
      options.mirrorX ? 1.0 : 0.0
    );

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  public captureSnapshotDataUrl(
    signature: OwnerSignature,
    presetLabel: string,
    viewMode: ViewMode,
    comparePos: number,
    lensPos: { x: number; y: number },
    lensRadius: number
  ): string {
    const out = document.createElement('canvas');
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return this.canvas.toDataURL('image/png');

    ctx.drawImage(this.canvas, 0, 0);

    const strokeW = Math.max(2, Math.round(out.width / 420));
    if (viewMode === 'split') {
      const splitX = Math.round(out.width * comparePos);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.92)';
      ctx.lineWidth = strokeW;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, out.height);
      ctx.stroke();
    } else if (viewMode === 'lens') {
      const cx = out.width * lensPos.x;
      const cy = out.height * lensPos.y;
      const r = lensRadius * Math.min(out.width, out.height);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.95)';
      ctx.lineWidth = strokeW;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (signature.watermarkOnSnapshot) {
      const pad = Math.max(16, Math.round(out.width * 0.02));
      const fontSize = Math.max(12, Math.round(out.width * 0.015));
      ctx.font = `600 ${fontSize}px Archivo, sans-serif`;
      const text = `${signature.appName}  ·  ${presetLabel}  ·  by ${signature.authorName}`;
      const metrics = ctx.measureText(text);
      const boxW = metrics.width + pad * 1.4;
      const boxH = fontSize * 2.1;

      ctx.fillStyle = 'rgba(9, 11, 14, 0.72)';
      ctx.fillRect(pad, out.height - pad - boxH, boxW, boxH);
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(pad, out.height - pad - boxH, 3, boxH);
      ctx.fillStyle = '#F1F3F5';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, pad + pad * 0.7, out.height - pad - boxH / 2);
    }

    return out.toDataURL('image/png');
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    gl.deleteBuffer(this.quadBuffer);
    gl.deleteProgram(this.extractProg);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.madProg);
    gl.deleteProgram(this.compositeProg);
    gl.deleteTexture(this.sourceTex);
    [this.extractTarget, this.blurHTarget, this.blurVTarget, this.statsTarget].forEach((t) => {
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    });
  }
}
