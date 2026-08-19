import type { CommandAction, Operator } from './types';

/**
 * Static demo data. In a real system these would come from the fleet /
 * identity services; here they are hard-coded so the prototype runs with no
 * backend.
 */

export const OPERATORS: Operator[] = [
  { id: 'op-ali', name: 'Ali Reyes', role: 'operator' },
  { id: 'op-mei', name: 'Mei Chen', role: 'operator' },
  { id: 'op-sam', name: 'Sam Okafor', role: 'operator' },
  { id: 'sup-jordan', name: 'Jordan Blake', role: 'supervisor' },
];

export const ROBOTS: string[] = ['R-07', 'R-09', 'R-14', 'R-22', 'R-31'];

export const ACTIONS: CommandAction[] = ['Reroute', 'Hold', 'Resume', 'Speed limit'];

/** Suggested targets per action to make the demo form quick to use. */
export const TARGET_SUGGESTIONS: Record<CommandAction, string[]> = {
  Reroute: ['Dock B', 'Dock C', 'Lane 3', 'Bay 1', 'Staging North'],
  Hold: ['—'],
  Resume: ['—'],
  'Speed limit': ['0.5 m/s', '1.0 m/s', '1.5 m/s'],
};
