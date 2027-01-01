import type { CanvasTexture, DataTexture } from "three";
export interface Sponsor { word: string; bg: string; fg: string; accent: string; mark: string; icon: string; font: string; tag: string; id: keyof typeof IDENTITY }
export interface Row { text: string; font?: string }
export declare const IDENTITY: { glint: 0; slam: 1; hex: 2; chrome: 3; particles: 4; flap: 5; neon: 6; streaks: 7 };
export declare const GLYPHS: string, GLYPH_SETS: string[], GLYPH_ROWS_PER_SET: number, WORD_ROWS: number, SDF_SPREAD: number;
export declare function sponsorAtlas(s: readonly Sponsor[]): { texture: CanvasTexture; canvas: HTMLCanvasElement; redraw(): void };
export declare function glyphSheet(): { texture: CanvasTexture; canvas: HTMLCanvasElement; adv: Float32Array[]; redraw(): void; codes(text: string): number[]; width(text: string, set?: number): number };
export declare function wordsAtlas(): { texture: CanvasTexture; canvas: HTMLCanvasElement; widths: Float32Array; draw(rows: readonly (Row | null)[]): Float32Array; redraw(): void };
export declare function sdfTexture(c: HTMLCanvasElement, channel?: number): DataTexture;
export declare function crestAtlas(teams: { name: string; short: string; kit: { jersey: string; trim: string; ink: string } }[]): { texture: CanvasTexture; redraw(): void };
