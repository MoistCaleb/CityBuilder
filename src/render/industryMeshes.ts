// Meshes for the tools chain: diggings, charcoal pile, bloomery, smithy. (Owned by the tools-chain work.)
import type { Building } from '../sim/types';
import type { BView, MeshCtx } from './town';

/** Builds the mesh for a tools-chain building. Returns false if the kind isn't one of ours. */
export function makeIndustryMesh(b: Building, ctx: MeshCtx): boolean {
  void b; void ctx;
  return false;
}

/** Per-frame animation (smoke, glowing forge, ore heaps). */
export function updateIndustryMesh(b: Building, view: BView, t: number) {
  void b; void view; void t;
}
