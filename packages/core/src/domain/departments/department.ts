export const DEPARTMENT_KINDS = [
  'BOARD',
  'PRODUCT',
  'ENGINEERING',
  'QUALITY',
  'DESIGN',
  'PEOPLE',
  'FINANCE',
  'CONTENT',
] as const;
export type DepartmentKind = (typeof DEPARTMENT_KINDS)[number];

export interface Department {
  id: string;
  name: string;
  kind: DepartmentKind;
  /** Hex color used as visual identity (floor tint, avatar accent). */
  color: string;
  /** Home room in the world layout, if any. */
  roomId: string | null;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value);
}
