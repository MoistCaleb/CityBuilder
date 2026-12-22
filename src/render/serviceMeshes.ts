// Meshes for services: well, cemetery (graves grow with each burial), healer's hut. (Owned by the services work.)
import type { Building } from '../sim/types';
import type { BView, MeshCtx } from './town';

/** Builds the mesh for a service building. Returns false if the kind isn't one of ours. */
export function makeServiceMesh(b: Building, ctx: MeshCtx): boolean {
  void b; void ctx;
  return false;
}

/** Per-frame updates (e.g. add a gravestone when b.graves grows; keep state in view.extra). */
export function updateServiceMesh(b: Building, view: BView, t: number) {
  void b; void view; void t;
}
