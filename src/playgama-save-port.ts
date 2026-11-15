import type { PlaygamaStoragePort } from './playgama-storage.ts';
import { PROGRESS_KEY, parseProgress, mergeProgress } from './progress.ts';
import { RECORDS_KEY } from './records.ts';
import { TUTORIAL_KEYS } from './tutorial.ts';
import { CONTROL_LAYOUT_KEY, parseControlLayout } from './control-layout.ts';

type NativeSaveSdk = {
  platformService: { getIsCloudSaveSupported?: () => boolean };
  cloudSaveApi?: {
    getState(): Promise<unknown>;
    setItems(data: Record<string, unknown>): Promise<unknown>;
  };
};

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nativeSdk(value: unknown): value is NativeSaveSdk {
  return object(value) && object(value.platformService)
    && (value.platformService.getIsCloudSaveSupported === undefined
      || typeof value.platformService.getIsCloudSaveSupported === 'function');
}

function savedString(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new Error('Invalid Playgama cloud value');
  return value;
}

/** Public platform.sdk escape hatch: Bridge 2.3.1 hides cloud errors in storage.get/set. */
export function createPlaygamaSavePort(sdk: unknown, fallback: PlaygamaStoragePort, platformId?: string): PlaygamaStoragePort {
  function mode(): 'cloud' | 'local' {
    // Bridge's preview and QA adapters have no native SDK. QA storage is
    // simulated by its parent tool; neither transport confirms cloud delivery.
    if (platformId === 'mock' || platformId === 'qa_tool') return 'local';
    if (!nativeSdk(sdk)) throw new Error('Playgama storage capability unavailable');
    if (!sdk.platformService.getIsCloudSaveSupported) {
      // Native v1.js predates this optional getter. Bridge defaults only this
      // provider to cloud support; the wrapper must report its capability.
      if (platformId !== 'playgama') throw new Error('Playgama storage capability unavailable');
      cloud();
      return 'cloud';
    }
    const supported = sdk.platformService.getIsCloudSaveSupported();
    if (supported === true) return 'cloud';
    if (supported === false) return 'local';
    throw new Error('Invalid Playgama storage capability');
  }

  function cloud() {
    if (!nativeSdk(sdk) || !sdk.cloudSaveApi
      || typeof sdk.cloudSaveApi.getState !== 'function'
      || typeof sdk.cloudSaveApi.setItems !== 'function') {
      throw new Error('Playgama cloud API unavailable');
    }
    return sdk.cloudSaveApi;
  }

  async function snapshot(): Promise<Record<string, unknown>> {
    const data = await cloud().getState();
    if (!object(data)) throw new Error('Invalid Playgama cloud response');
    return { ...data };
  }

  return {
    get mode() { return mode(); },
    async get(keys, parse) {
      if (mode() === 'local') return fallback.get(keys, parse);
      const data = await snapshot();
      return keys.map(key => key === CONTROL_LAYOUT_KEY ? parseControlLayout(data[key]) : savedString(data[key]));
    },
    async set(keys, values) {
      if (mode() === 'local') {
        await fallback.set(keys, values);
        // Local success is useful, but does not acknowledge delivery to cloud storage.
        return false;
      }
      const data = await snapshot();
      const updates = Object.fromEntries(keys.map((key, index) => [key, values[index]]));
      if (Object.hasOwn(updates, PROGRESS_KEY)) {
        const remote = parseProgress(savedString(data[PROGRESS_KEY]), savedString(data[RECORDS_KEY]));
        updates[PROGRESS_KEY] = JSON.stringify(mergeProgress(remote, parseProgress(updates[PROGRESS_KEY])));
      }
      for (const key of TUTORIAL_KEYS) {
        if (Object.hasOwn(updates, key) && data[key] === 'true') updates[key] = 'true';
      }
      // Match the native contract's full-state write and preserve unrelated saved keys.
      const result = await cloud().setItems({ ...data, ...updates });
      if (result === false) throw new Error('Playgama cloud write not acknowledged');
    },
  };
}
