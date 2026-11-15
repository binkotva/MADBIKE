import { CONTROL_LAYOUT_KEY, parseControlLayout } from '../control-layout.ts';
import { PlaygamaStorage, type PlaygamaStoragePort } from '../playgama-storage.ts';
import type { SaveStorage } from '../cloud-storage.ts';
import { PREFERENCE_KEY } from '../music.ts';


export type StageConfig = {
  namespace: string;
  keyboard: boolean;
  choice: 'absent' | 'invalid' | 'classic' | 'alternative';
  retention: 'local' | 'unconfirmed' | 'reject' | 'pending';
  language: 'ru' | 'en';
  reset: boolean;
  cleanup: boolean;
  bootFailure: boolean;
};
export type StageEntry = {
  keyboard?: boolean;
  language?: string;
  boot: () => Promise<SaveStorage>;
  inspect: () => unknown;
  release: () => void;
};

export function parseStageConfig(search: string): StageConfig | undefined {
  const query = new URLSearchParams(search);
  if (!query.has('qa')) return;
  const allowed = new Set(['qa', 'case', 'input', 'choice', 'retention', 'lang', 'reset', 'cleanup', 'boot']);
  for (const key of query.keys()) {
    if (!allowed.has(key) || query.getAll(key).length !== 1) throw new Error('Invalid QA configuration');
  }
  const name = query.get('case') ?? '';
  const input = query.get('input');
  const choice = query.get('choice');
  const retention = query.get('retention');
  const language = query.get('lang');
  if (query.get('qa') !== 'controls01' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(name)
    || (input !== 'keyboard' && input !== 'touch')
    || (choice !== 'absent' && choice !== 'invalid' && !parseControlLayout(choice))
    || !['local', 'unconfirmed', 'reject', 'pending'].includes(retention ?? '')
    || (language !== 'ru' && language !== 'en')
    || (query.has('reset') && query.get('reset') !== '1')
    || (query.has('cleanup') && query.get('cleanup') !== '1')
    || (query.has('boot') && query.get('boot') !== 'fail')
    || (query.has('reset') && query.has('cleanup'))) throw new Error('Invalid QA configuration');
  return {
    namespace: `madbike:qa:controls01:${name}:v1`, keyboard: input === 'keyboard',
    choice: choice as StageConfig['choice'], retention: retention as StageConfig['retention'],
    language, reset: query.has('reset'), cleanup: query.has('cleanup'), bootFailure: query.has('boot'),
  };
}

type Stored = { local: Record<string, string>; sdk: Record<string, string> };
function parseStored(raw: string): Stored {
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || !('local' in value) || !('sdk' in value)) throw new Error('Invalid QA storage');
  for (const group of [value.local, value.sdk]) {
    if (!group || typeof group !== 'object' || Array.isArray(group)
      || Object.values(group).some(item => typeof item !== 'string')) throw new Error('Invalid QA storage');
  }
  return value as Stored;
}

/** Called before Platform construction/initialize. No SDK or unprefixed save access. */
export function prepareStage(search: string, storage: () => Storage): StageEntry | undefined {
  let config: StageConfig | undefined;
  try { config = parseStageConfig(search); }
  catch (error) {
    return { boot: async () => { throw error; }, inspect: () => ({ error: 'Invalid QA configuration' }), release() {} };
  }
  if (!config) return;
  const setup = config;
  let data: Stored | undefined;
  let released = false;
  let pendingRelease: (() => void) | undefined;
  let store: SaveStorage | undefined;
  return {
    keyboard: setup.keyboard,
    language: setup.language,
    inspect: () => ({ namespace: setup.namespace, fixture: true, retention: setup.retention,
      persistent: store?.persistent, data }),
    release() { released = true; pendingRelease?.(); },
    async boot() {
      if (setup.bootFailure) throw new Error('QA authoritative boot failure');
      const durable = storage();
      if (setup.cleanup) {
        durable.removeItem(setup.namespace);
        throw new Error('QA namespace removed; no game or owner save was opened');
      }
      const raw = setup.reset ? null : durable.getItem(setup.namespace);
      if (raw === null) {
        const seed: Record<string, string> = { [PREFERENCE_KEY]: 'false' };
        if (setup.choice !== 'absent') seed[CONTROL_LAYOUT_KEY] = setup.choice;
        data = { local: { ...seed }, sdk: { ...seed } };
        durable.setItem(setup.namespace, JSON.stringify(data));
      } else data = parseStored(raw);
      const state = data;
      const save = () => durable.setItem(setup.namespace, JSON.stringify(state));
      const local: SaveStorage = {
        getItem: key => state.local[key] ?? null,
        setItem(key, value) {
          if (setup.retention === 'reject' && key === CONTROL_LAYOUT_KEY) throw new Error('QA rejected preference write');
          state.local[key] = value;
          save();
        },
      };
      // Tutorial stays unseen in new seeds; Begin and semantic observations remain real.
      if (setup.retention === 'local' || setup.retention === 'reject') {
        store = local;
        return store;
      }
      const port: PlaygamaStoragePort = {
        mode: setup.retention === 'unconfirmed' ? 'local' : 'cloud',
        async get(keys) { return keys.map(key => state.sdk[key] ?? null); },
        async set(keys, values) {
          if (setup.retention === 'pending' && keys.includes(CONTROL_LAYOUT_KEY) && !released) {
            await new Promise<void>(resolve => { pendingRelease = resolve; });
          }
          keys.forEach((key, index) => { state.sdk[key] = values[index]; });
          save();
          if (setup.retention === 'unconfirmed') return false;
        },
      };
      store = await PlaygamaStorage.load(port, () => local);
      return store;
    },
  };
}

export function attachStageInspector(entry: StageEntry, snapshot: () => unknown): void {
  const details = document.createElement('details');
  details.id = 'controls-stage-evidence';
  details.style.cssText = 'position:fixed;bottom:0;left:0;z-index:200;background:#142330;color:#eee9ca;font:14px monospace;max-width:100vw;max-height:50vh;overflow:auto';
  const summary = document.createElement('summary');
  summary.textContent = 'Isolated QA';
  const pre = document.createElement('pre');
  const refresh = document.createElement('button');
  refresh.textContent = 'Read real state';
  const release = document.createElement('button');
  release.textContent = 'Release pending transport';
  refresh.onclick = () => { pre.textContent = JSON.stringify({ fixture: entry.inspect(), game: snapshot() }, null, 2); };
  release.onclick = () => entry.release();
  details.append(summary, refresh, release, pre);
  document.body.append(details);
}
