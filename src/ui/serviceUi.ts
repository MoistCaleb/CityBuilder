// UI lines for services. (Owned by the services work.)
import type { Building, UIState } from '../sim/types';

/** Extra rows for a service building's (or a house's water) info card (HTML strings, one per row). */
export function serviceBuildingLines(b: Building, s: UIState): string[] { void b; void s; return []; }
