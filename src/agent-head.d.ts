interface Mood {
  name: string;
  bow: number;
  tilt: number;
  open: number;
  smile: number;
  slant: number;
  wink: number;
  corners: number[][];
}
export const MOODS: Mood[];
export function head(
  state: Mood & { sharp: number; blink: boolean; look: number[] },
  size: "small" | "large",
  id: string,
): string;
