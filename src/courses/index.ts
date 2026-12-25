import type { Mood } from "../render/mood";
import type { Course } from "../sim/course";
import type { Scenery } from "../world/world";
import alps from "./alps";
import harbour from "./harbour";
import isle from "./isle";
import neon from "./neon";
import test from "./test";

/** Each from 0, not there, to 1. Bells are cowbells far away; `night` is a city's hum and distant traffic. */
export interface Ambience { rain?: number; night?: number; wind?: number; bells?: number; cicadas?: number; gulls?: number }
export interface CourseInfo {
  /** Folder name, picture name and key in saved games. Never changes. */
  id: string;
  name: string;
  /** One short sentence for its page in the menu. */
  line: string;
  /** What kind of place, and when. */
  sort: string;
  /** Goes up when the layout changes, so that old best times and ghosts are dropped. */
  version: number;
  difficulty: 1 | 2 | 3;
  /** Seconds for a gold, silver and bronze medal. */
  medals: [number, number, number];
  mood: Mood;
  make(): Course;
  scenery(): Promise<Scenery>;
  /** What is heard all around, besides the sea and tunnels, which have their places in `Course.air`. */
  ambience?: Ambience;
  /** Reachable with ?debug&course= only, and not part of the finished game. */
  hidden?: boolean;
}

/** In the order of the menu. */
export const COURSES: CourseInfo[] = [harbour, isle, neon, alps, ...(import.meta.env.DEV ? [test] : [])];
export const listed = COURSES.filter((c) => !c.hidden);
export const infoOf = (id: string | null | undefined): CourseInfo => COURSES.find((c) => c.id === id) ?? COURSES[0];
/** 0 none, 1 bronze, 2 silver, 3 gold. */
export const medalFor = (c: CourseInfo, time: number | null) => (time === null ? 0 : 3 - (c.medals.findIndex((m) => time <= m) + 4) % 4);
