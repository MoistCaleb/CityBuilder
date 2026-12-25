// Which kinds are drawn by the building kit (src/render/kit.ts) rather than the old box-and-cone code in town.ts and
// the *Meshes.ts modules. Each group of buildings lives in its own file, so the groups can be redesigned separately.
// A kind listed here wins; one not listed falls back to the old drawing.
import type { Building, Kind } from '../../sim/types';
import type { BView, MeshCtx } from '../town';
import * as food from './food';
import * as industry from './industry';
import * as services from './services';
import * as defence from './defence';

export type KitBuilders = Partial<Record<Kind, (b: Building, ctx: MeshCtx) => void>>;
export type KitUpdaters = Partial<Record<Kind, (b: Building, view: BView, t: number) => void>>;

export const KIT_BUILD: KitBuilders = { ...food.build, ...industry.build, ...services.build, ...defence.build };
export const KIT_UPDATE: KitUpdaters = { ...food.update, ...industry.update, ...services.update };
