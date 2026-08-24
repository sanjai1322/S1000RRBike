export type FinishId = '01_red' | '02_blue' | '03_white' | '04_olive'

export interface Finish {
  id: FinishId
  label: string
  note: string
  swatch: string
  darkFloor: number
  darkCeil: number
  clearcoat: number
  clearcoatRoughness: number
  tint: string
  iridescence: number
  iridescenceIOR: number
  thicknessRange: [number, number]
  roughness: number
  metalness: number
}

export const FINISHES: Finish[] = [
  {
    id: '01_red',
    label: 'Racing Red',
    note: 'High-chroma metallic red',
    swatch: '#d91a2a',
    darkFloor: 0.015,
    darkCeil: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    tint: '#d91a2a',
    iridescence: 0,
    iridescenceIOR: 1.3,
    thicknessRange: [100, 400],
    roughness: 0.1,
    metalness: 0.3,
  },
  {
    id: '02_blue',
    label: 'Nocturne Blue',
    note: 'Midnight metallic · thin-film shift',
    swatch: '#003da5',
    darkFloor: 0.015,
    darkCeil: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    tint: '#003da5',
    iridescence: 0,
    iridescenceIOR: 1.4,
    thicknessRange: [180, 330],
    roughness: 0.2,
    metalness: 0.6,
  },
  {
    id: '03_white',
    label: 'Alpine White',
    note: 'Warm off-white · pearlescent',
    swatch: '#ffffff',
    darkFloor: 0.02,
    darkCeil: 0.15,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    tint: '#ffffff',
    iridescence: 0,
    iridescenceIOR: 1.3,
    thicknessRange: [200, 500],
    roughness: 0.2,
    metalness: 0.1,
  },
  {
    id: '04_olive',
    label: 'Heritage Olive',
    note: 'Deep muted green · matte metallic',
    swatch: '#4a5338',
    darkFloor: 0.015,
    darkCeil: 0.12,
    clearcoat: 0,
    clearcoatRoughness: 0.8,
    tint: '#4a5338',
    iridescence: 0,
    iridescenceIOR: 1.3,
    thicknessRange: [100, 400],
    roughness: 0.8,
    metalness: 0.1,
  }
]

export const DEFAULT_FINISH: FinishId = '01_red'

export function findFinish(id: FinishId | null): Finish | undefined {
  if (!id) return undefined
  return FINISHES.find((f) => f.id === id)
}
