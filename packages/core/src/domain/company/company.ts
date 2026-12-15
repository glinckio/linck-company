export interface Company {
  id: string;
  name: string;
  /** The user. Shown in the UI; the director has no avatar. */
  directorName: string;
  foundedAtMinute: number;
}
