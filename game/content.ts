// The content tables, with types.
import * as E from '../content/economy.mjs';
import * as X from '../content/tech.mjs';
import * as Y from '../content/story.mjs';
import * as Z from '../content/parts.mjs';
import * as W from '../content/awards.mjs';
import * as S from '../content/sky.mjs';
export type Bag = Record<string, number>;
export interface Resource {
  id: string;
  name: string;
  color: string;
  tier: number;
  note: string;
}
export interface Role {
  id: string;
  name: string;
  color: string;
  tech: string;
  note: string;
}
export interface Building {
  id: string;
  name: string;
  cat: string;
  era: number;
  w: number;
  d: number;
  h: number;
  cost: Bag;
  growth: number;
  work: number;
  power: number;
  note: string;
  gives?: Bag;
  use?: Bag;
  make?: Bag;
  rate?: number;
  group?: string;
}
export interface Tech {
  id: string;
  era: number;
  name: string;
  note: string;
  cost: Bag;
  growth: number;
  ranks: number;
  gives: Bag;
  unlocks: string[];
  req: string[];
  gate: [string, number] | null;
}
export interface Mega {
  id: string;
  name: string;
  era: number;
  stages: number;
  cost: Bag;
  step: number;
  work: number;
  gives: Bag;
  note: string;
}
export const RESOURCES = E.RESOURCES as unknown as Resource[],
  STATS = E.STATS as string[],
  ROLES = E.ROLES as unknown as Role[],
  ERAS = E.ERAS as unknown as { name: string; note: string }[],
  MARKS = E.MARKS as unknown as { name: string; cost: Bag; gain: number }[],
  BUILDINGS = E.BUILDINGS as unknown as Building[],
  MEGAS = E.MEGAS as unknown as Mega[];
export const TECHS = X.TECHS as unknown as Tech[],
  PERKS = X.PERKS as unknown as {
    id: string;
    name: string;
    note: string;
    cost: number;
    growth: number;
    ranks: number;
    gives: Bag;
  }[];
export const EVENTS = Y.EVENTS as unknown as {
    id: string;
    name: string;
    era: number;
    seconds: number;
    effect: Bag;
    good: number;
    text: string;
    mend: string;
  }[],
  FACTIONS = Y.FACTIONS as {
    id: string;
    name: string;
    color: string;
    stat: string;
    likes: string;
    note: string;
    hello: string;
  }[],
  LOGS = Y.LOGS as [string, [string, any], string][],
  GOALS = Y.GOALS as unknown as { id: string; title: string; body: string; need: [string, string, number] }[],
  MODES = Y.MODES as { id: string; name: string; note: string }[],
  BARKS = Y.BARKS as Record<string, string[]>;
export const PARTS = Z.PARTS as unknown as { slot: string; list: { name: string; era: number; gives: Bag; note: string }[] }[],
  STAT_NAMES = Z.STAT_NAMES as Record<string, string>,
  STAMPS = Z.STAMPS as { name: string; list: string[] }[];
export const AWARDS = W.AWARDS as { id: string; name: string; note: string; test: (f: any) => boolean }[];
export interface Meeting {
  id: string;
  name: string;
  text: string;
  choices: { label: string; gives: Bag }[];
}
export const MODULES = S.MODULES as unknown as {
    id: string;
    name: string;
    color: string;
    gives: Bag;
    likes: string;
    hates: string;
    note: string;
  }[],
  SUNS = S.STAR_KINDS as unknown as { id: string; name: string; color: string; gives: Bag }[],
  SKIES = S.SKIES as unknown as { id: string; name: string; note: string; gives: Bag }[],
  STARS = S.STARS as { x: number; y: number; sky: number; name: string; depth: number }[],
  LANES = S.LANES as [number, number][],
  MEETINGS = [...S.MEETINGS, S.LAST_MEETING] as unknown as Meeting[];
