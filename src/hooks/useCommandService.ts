import { useSyncExternalStore } from 'react';
import { CommandService } from '../lib/commandService';
import type { QueueSnapshot } from '../types';

/**
 * A single app-wide service instance. It lives outside React so that timers
 * and queue state survive re-renders.
 */
export const commandService = new CommandService();

/** Subscribe a component to the live queue snapshot. */
export function useCommandService(): QueueSnapshot {
  return useSyncExternalStore(
    commandService.subscribe,
    commandService.getSnapshot,
    commandService.getSnapshot,
  );
}
