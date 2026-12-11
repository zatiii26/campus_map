export const reliefOptions = [1, 2.5, 4, 5] as const
export type Relief = typeof reliefOptions[number]
export const defaultRelief: Relief = 4
export const reliefNames: Record<Relief, string> = { 1: "原始", 2.5: "自然", 4: "展示", 5: "强化" }

export function parseRelief(value: string | null): Relief {
  return reliefOptions.find((factor) => factor === Number(value)) ?? defaultRelief
}
