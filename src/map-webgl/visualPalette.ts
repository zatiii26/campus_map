// Preview palettes only affect shared surface colours and light intensities.
export interface VisualPalette {
  terrain: readonly [string, string, string]
  roadMain: string
  roadSecondary: string
  curb: string
  paving: string
  warmth: number
  wall: string
  trim: string
  roof: string
  hemisphere: number
  ambient: number
  sun: number
  fill: number
}

export const originalPalette: VisualPalette = {
  terrain: ['#c9d8b3', '#abbf9c', '#90a68d'],
  roadMain: '#c8c0af', roadSecondary: '#bbb2a1', curb: '#aea797', paving: '#e1dbd0',
  warmth: 0, wall: '#e8dfce', trim: '#c4b79f', roof: '#f2eee4',
  hemisphere: 1.40, ambient: 0.22, sun: 1.90, fill: 0.50,
}

const palettes: Record<'a' | 'b' | 'c', VisualPalette> = {
  a: {
    terrain: ['#bbd2a4', '#a2bd90', '#87a280'],
    roadMain: '#c7bfaf', roadSecondary: '#b7ae9e', curb: '#a39b8a', paving: '#dfd9cd',
    warmth: 0.24, wall: '#e6d9c1', trim: '#b9a58d', roof: '#f2e9d9',
    hemisphere: 1.32, ambient: 0.22, sun: 1.95, fill: 0.46,
  },
  b: {
    // The three terrain stops match the ee3df21 colour ramp.
    terrain: ['#afc49c', '#9bb587', '#849e78'],
    roadMain: '#c2b39e', roadSecondary: '#ac9c88', curb: '#968977', paving: '#ded0b9',
    warmth: 0.72, wall: '#dfc9a7', trim: '#ad9270', roof: '#efdfbc',
    hemisphere: 1.20, ambient: 0.16, sun: 2.05, fill: 0.39,
  },
  c: {
    terrain: ['#b3cd97', '#92b47f', '#759777'],
    roadMain: '#c8beaf', roadSecondary: '#b4a999', curb: '#a09583', paving: '#dfd4c1',
    warmth: 0.52, wall: '#e4d1b3', trim: '#b49c7f', roof: '#f0e3c9',
    hemisphere: 1.24, ambient: 0.18, sun: 2.03, fill: 0.43,
  },
}

// SVG material colours are adjusted for the WebGL light and tone mapping.
export const campusPalette: VisualPalette = {
  terrain: ['#bcd4a3', '#a0bf8e', '#88a779'],
  roadMain: '#978a72', roadSecondary: '#b2a691', curb: '#7e7864', paving: '#e6dfcb',
  warmth: 0, wall: '#eee4d1', trim: '#9d9078', roof: '#f8f3e7',
  hemisphere: 1.57, ambient: 0.38, sun: 1.60, fill: 0.54,
}

export const facilityInk = {
  ramp: '#36765d', elevator: '#416f9c', toilet: '#6b5b90', entrance: '#95682d', parking: '#36787b',
}

export function getVisualPalette(search: string): VisualPalette {
  const key = new URLSearchParams(search).get('visual')
  return key === 'a' || key === 'b' || key === 'c' ? palettes[key] : campusPalette
}
