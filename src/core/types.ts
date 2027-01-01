export interface RoadRaw { k: string; n?: string; br?: 1; tn?: 1; p: number[] }
export interface BuildingRaw { p: number[]; h: number; n?: string }
export interface AreaRaw { k: 'park' | 'water' | 'wood' | 'grass' | 'pitch'; p: number[] }
export type FacilityKind = 'cafe' | 'hospital' | 'clinic' | 'fire' | 'police' | 'school' | 'library' | 'townhall' | 'market' | 'food' | 'bank';
export interface FacilityRaw { id: string; k: FacilityKind; n: string; x: number; z: number; b?: string }
export interface MapRaw {
  v: number;
  source: string;
  origin: { lat: number; lon: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  roads: RoadRaw[];
  buildings: BuildingRaw[];
  areas: AreaRaw[];
  waterways: { p: number[]; w: number }[];
  rails: { p: number[] }[];
  facilities: FacilityRaw[];
  landmarks?: { n: string; t: string; x: number; z: number }[];
}
export interface Vec2 { x: number; z: number }
