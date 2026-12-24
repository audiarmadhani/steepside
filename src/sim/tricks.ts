export interface Flip { name: string; roll: number; yaw: number; time: number; points: number }
export interface Grab { name: string; hand: "L" | "R"; to: "toe" | "heel" | "nose" | "tail"; points: number }
/** One button plus a direction. Up is the way you're going. */
export const FLIPS: Record<"none" | "left" | "right" | "up" | "down", Flip> = {
  none: { name: "Kickflip", roll: 1, yaw: 0, time: 0.42, points: 100 },
  left: { name: "Heelflip", roll: -1, yaw: 0, time: 0.42, points: 110 },
  right: { name: "Pop Shove-it", roll: 0, yaw: 0.5, time: 0.4, points: 90 },
  up: { name: "Tre Flip", roll: 1, yaw: 1, time: 0.56, points: 220 },
  down: { name: "Varial Flip", roll: 1, yaw: 0.5, time: 0.48, points: 150 },
};
export const GRABS: Record<"none" | "left" | "right" | "up" | "down", Grab> = {
  none: { name: "Indy", hand: "R", to: "toe", points: 120 },
  left: { name: "Melon", hand: "L", to: "heel", points: 130 },
  right: { name: "Stalefish", hand: "R", to: "heel", points: 160 },
  up: { name: "Nose Grab", hand: "L", to: "nose", points: 140 },
  down: { name: "Tail Grab", hand: "R", to: "tail", points: 140 },
};
export const GRINDS = ["50-50", "5-0", "Nosegrind", "Boardslide"] as const;
export type Way = keyof typeof FLIPS;
export const way = (x: number, y: number): Way => (Math.abs(x) < 0.4 && Math.abs(y) < 0.4 ? "none" : Math.abs(x) > Math.abs(y) ? (x < 0 ? "left" : "right") : y > 0 ? "up" : "down");
