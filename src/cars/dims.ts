/** Sizes and names shared by the car bodies, which come from the sideways project. */
export const CAR = { halfTrack: 0.78, halfBase: 1.25, wheelRadius: 0.34, wheelWidth: 0.24, halfWidth: 0.85, halfLength: 2.02 } as const;
export const CAR_PARTS = ["frontBumper", "rearBumper", "bonnet", "spoiler", "leftDoor", "rightDoor"] as const;
export type CarPart = (typeof CAR_PARTS)[number];
export type TyreKind = "street" | "slick" | "drift" | "gravel" | "studded";
