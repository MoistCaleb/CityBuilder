// UI lines for the tools chain. (Owned by the tools-chain work.)
import type { Building, Tool, UIState } from '../sim/types';

/** Extra rows for a tools-chain building's info card (HTML strings, one per row). */
export function industryBuildingLines(b: Building, s: UIState): string[] { void b; void s; return []; }

/** One row for a villager's card describing their tool, or '' for none. */
export function toolLine(tool: Tool | null): string { void tool; return ''; }

/** A compact top-bar item for tools/iron (HTML), or '' to show nothing. */
export function industryTopItem(s: UIState): string { void s; return ''; }
