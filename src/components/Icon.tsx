import type { CSSProperties } from 'react'

/**
 * 自绘图标集：24×24 线性图标，stroke 使用 currentColor。
 * 只保留本项目实际用到的图形，避免引入第三方图标库。
 */
const PATHS: Record<string, string> = {
  /* 导航 */
  map: '<path d="M9 3 3 5.5v15L9 18l6 3 6-2.5v-15L15 6 9 3Z"/><path d="M9 3v15"/><path d="M15 6v15"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.6" cy="6" r=".9" fill="currentColor" stroke="none"/><circle cx="3.6" cy="12" r=".9" fill="currentColor" stroke="none"/><circle cx="3.6" cy="18" r=".9" fill="currentColor" stroke="none"/>',
  message:
    '<path d="M21 11.4a8.5 8.5 0 0 1-9 8.4 10 10 0 0 1-3.9-.9L3 20.6l1.7-4.3A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.4Z"/>',
  inbox:
    '<path d="M4 13h4l1.6 2.6h4.8L16 13h4"/><path d="M4 13V6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5V13"/><path d="M4 13v4.5A1.5 1.5 0 0 0 5.5 19h13a1.5 1.5 0 0 0 1.5-1.5V13"/>',
  chart: '<path d="M4 20V11M10 20V4M16 20v-6M2 20h20"/>',
  shield: '<path d="M12 3 4.5 5.8v5.6c0 4.6 3.2 7.7 7.5 9 4.3-1.3 7.5-4.4 7.5-9V5.8L12 3Z"/>',
  building:
    '<path d="M4 21V5.6L12 3l8 2.6V21"/><path d="M4 21h16"/><path d="M9.5 21v-5h5v5"/><path d="M8.5 9h2M13.5 9h2M8.5 12.5h2M13.5 12.5h2"/>',
  users:
    '<circle cx="9" cy="8.5" r="3.2"/><path d="M2.8 20a6.2 6.2 0 0 1 12.4 0"/><path d="M16.8 5.6a3 3 0 0 1 0 5.8"/><path d="M17.6 14.4A6 6 0 0 1 21.4 20"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',

  /* 操作 */
  search: '<circle cx="11" cy="11" r="7.5"/><path d="M21 21l-4.2-4.2"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M20 6.5 9.2 17.3l-5.2-5.2"/>',
  alert:
    '<path d="M12 9.5v4.2"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/><path d="M10.3 4.2 2.6 17.8A1.9 1.9 0 0 0 4.3 20.7h15.4a1.9 1.9 0 0 0 1.7-2.9L13.7 4.2a1.9 1.9 0 0 0-3.4 0Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.4"/><circle cx="12" cy="7.9" r=".9" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  chevronDown: '<path d="M6 9.5 12 15.5 18 9.5"/>',
  chevronRight: '<path d="M9.5 6 15.5 12 9.5 18"/>',
  arrowRight: '<path d="M4.5 12h15"/><path d="M13.5 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19.5 12h-15"/><path d="M10.5 6l-6 6 6 6"/>',
  arrowUp: '<path d="M12 19.5v-15"/><path d="M6 10.5l6-6 6 6"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4.5V10h-5.5"/>',
  download: '<path d="M12 3.5v11.5"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 20h15"/>',
  edit: '<path d="M4 20h4L20.2 7.8l-4-4L4 16v4Z"/><path d="M14.5 5.5l4 4"/>',
  trash: '<path d="M4 7h16"/><path d="M9.5 7V4.2h5V7"/><path d="M6.2 7 7.3 20h9.4L17.8 7"/><path d="M10.5 11v5.5M13.5 11v5.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.4l3.4 2"/>',
  pin: '<path d="M12 21.2c4.4-4.2 7-7.6 7-11a7 7 0 1 0-14 0c0 3.4 2.6 6.8 7 11Z"/><circle cx="12" cy="10.2" r="2.6"/>',
  phone:
    '<path d="M5.6 3.2h3.1l1.9 4.7-2.4 1.5a11.4 11.4 0 0 0 5.6 5.5l1.5-2.3 4.7 1.8v3.2a2 2 0 0 1-2.2 2A16.6 16.6 0 0 1 3.6 5.4a2 2 0 0 1 2-2.2Z"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="1.6"/><path d="M3.6 6.5 12 13l8.4-6.5"/>',
  star: '<path d="M12 3.6l2.6 5.4 5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.9l5.9-.9L12 3.6Z"/>',
  filter: '<path d="M3.5 5h17l-6.8 7.8V19l-3.4 1.8v-8L3.5 5Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.8 2.2c-.7.5-1.4 1-1.4 2v.4"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/>',
  send: '<path d="M21 3 10.4 13.6"/><path d="M21 3l-6.6 18-4-8.4L2 8.6 21 3Z"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4.5"/>',
  reply: '<path d="M9.5 14 4 8.5 9.5 3"/><path d="M4 8.5h9.2A6.3 6.3 0 0 1 19.5 14.8V17"/>',
  eye: '<path d="M2.5 12S6 6.2 12 6.2 21.5 12 21.5 12 18 17.8 12 17.8 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.2"/><path d="M8 10.5V7.9a4 4 0 0 1 8 0v2.6"/>',
  save: '<path d="M4.5 4h11.6L20 7.9V20H4.5z"/><path d="M8.4 4v5.2h7.2V4"/><rect x="8.4" y="12.6" width="7.2" height="7.4" rx="1.2"/>',
  file: '<path d="M6 3h8.2L19 7.8V21H6z"/><path d="M14 3v5h5"/><path d="M9.5 12.5h6M9.5 16h4"/>',
  locate: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 1.5v2.5M12 20v2.5M1.5 12H4M20 12h2.5"/>',
  layers:
    '<path d="M12 3.2 3.2 8 12 12.8 20.8 8 12 3.2Z"/><path d="M3.2 12.4 12 17.2l8.8-4.8"/><path d="M3.2 16.4 12 21.2l8.8-4.8"/>',
  sparkle: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5Z"/>',
  bell: '<path d="M18 8.6a6 6 0 1 0-12 0c0 5.8-2.2 7-2.2 7h16.4s-2.2-1.2-2.2-7Z"/><path d="M10.3 19.4a2 2 0 0 0 3.4 0"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18V3Z" fill="currentColor" stroke="none"/>',
  textSize: '<path d="M2.5 18 7.4 5.5 12.3 18"/><path d="M4.3 14.2h6.2"/><path d="M14.6 18l3.1-7.6L20.8 18"/><path d="M15.7 15.6h4"/>',
  accessibility:
    '<circle cx="12" cy="4.8" r="1.9"/><path d="M11.2 7.4h1.6v6.2h3.6"/><path d="M11.2 13.6a5.4 5.4 0 1 0 4.9 7"/><path d="M15.6 10.4h2.6l2.3 7.2"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.6 8.4 13.8 13.8 8.4 15.6 10.2 10.2 15.6 8.4Z"/>',

  /* 设施分类 */
  elevator:
    '<rect x="6.5" y="3" width="11" height="18" rx="1.6"/><path d="M9.6 9 12 6.6 14.4 9"/><path d="M9.6 15 12 17.4 14.4 15"/>',
  ramp:
    '<path d="M3 20h18"/><path d="M3.5 20 17 7.4"/><path d="M17 7.4V20"/><path d="M3.5 20v-3.2"/>',
  toilet:
    '<circle cx="11.4" cy="5" r="1.9"/><path d="M10.6 7.6h1.6v6.6h4.1"/><path d="M10.6 14.2a5.4 5.4 0 1 0 4.9 7"/><path d="M15.8 10.6h2.4l2.4 7.6"/>',
  entrance:
    '<path d="M13.5 3H19a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-5.5"/><path d="M9 8l4 4-4 4"/><path d="M13 12H3"/>',
  parking:
    '<circle cx="12" cy="12" r="9"/><path d="M9.8 16.8V7.2h3.4a2.9 2.9 0 0 1 0 5.8H9.8"/>',
}

export const ICON_PATHS: Record<string, string> = PATHS

export type IconName = keyof typeof PATHS

interface IconProps {
  name: string
  size?: number
  strokeWidth?: number
  className?: string
  style?: CSSProperties
}

export function Icon({ name, size = 18, strokeWidth = 1.7, className, style }: IconProps) {
  const inner = PATHS[name] ?? PATHS.info
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  )
}
