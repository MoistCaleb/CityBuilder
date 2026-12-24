// Kit-built buildings: industry (see kit/registry.ts). Each entry draws one kind into ctx.body, door to +z, within its
// DEFS footprint; the optional update runs every frame.
import type { KitBuilders, KitUpdaters } from './registry';

export const build: KitBuilders = {};
export const update: KitUpdaters = {};
