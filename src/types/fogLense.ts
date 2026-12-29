export type PresetId =
  | 'dense_fog'
  | 'light_fog'
  | 'rain'
  | 'lane_assist'
  | 'night_boost'
  | 'cartoon'
  | 'off'
  | 'custom';

export type ViewMode = 'lens' | 'split' | 'full';

export type ThemeMode = 'dark' | 'light';

export interface FogParams {
  /** Dark channel prior haze removal strength (0 to 1.2) */
  dehaze: number;
  /** Atmospheric haze threshold / veil suppression (0 to 1) */
  veilBias: number;
  /** Local adaptive contrast boost (0 to 1.5) */
  localContrast: number;
  /** Global exposure / brightness offset (-0.3 to 0.5) */
  exposure: number;
  /** Low-light gamma lift (0.6 to 2.2) */
  shadowLift: number;
  /** Unsharp mask edge sharpness (0 to 1.5) */
  sharpness: number;
  /** Sobel lane/edge highlight overlay intensity (0 to 1.2) */
  laneAssist: number;
  /** Color saturation multiplier (0 to 2.0) */
  saturation: number;
  /** Optical yellow/amber fog-cutting tint (0 to 1) */
  amberTint: number;
  /** Low-light spatial denoise blend (0 to 1) */
  denoise: number;
  /** Stylized high-contrast contour/posterize blend (0 to 1) */
  cartoon: number;
  /** Digital zoom factor (1 to 3) */
  zoom: number;
}

export interface FogPreset {
  id: Exclude<PresetId, 'custom'>;
  name: string;
  shortLabel: string;
  description: string;
  recommendedSceneId?: string;
  params: FogParams;
}

export interface DemoScene {
  id: string;
  name: string;
  condition: string;
  src: string;
  defaultPresetId: Exclude<PresetId, 'custom'>;
  defaultLensPos: { x: number; y: number };
}

export interface OwnerSignature {
  appName: string;
  authorName: string;
  authorEmail: string;
  tagline: string;
  copyright: string;
  githubUrl: string;
  apkReleaseUrl: string;
  license: string;
  version: string;
  watermarkOnSnapshot: boolean;
}

export type SourceKind = 'demo' | 'camera' | 'image' | 'video';

export type SliderKey = keyof FogParams;

export interface SliderConfig {
  key: SliderKey;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
  format?: (val: number) => string;
}
