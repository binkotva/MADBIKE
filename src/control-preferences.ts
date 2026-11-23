import { CONTROL_LAYOUT_KEY, parseControlLayout, type ControlLayout } from './control-layout.ts';
import type { SaveStorage } from './cloud-storage.ts';

/** One active choice; a UI draft is deliberately not a persistence owner. */
export class ControlPreferences {
  active: ControlLayout | null;
  private writeFailed = false;
  private explicit = false;
  private readonly storage: SaveStorage;

  private readonly defaultLayout: ControlLayout | null;

  constructor(storage: SaveStorage, defaultLayout: ControlLayout | null = null) {
    this.defaultLayout = defaultLayout;
    this.storage = storage;
    // Unreadable authoritative storage is not an absent preference.
    this.active = parseControlLayout(storage.getItem(CONTROL_LAYOUT_KEY)) ?? defaultLayout;
  }

  get warning(): boolean {
    return this.writeFailed || this.storage.persistent === false;
  }

  activate(): void {
    if (this.explicit) return;
    this.active = parseControlLayout(this.storage.getItem(CONTROL_LAYOUT_KEY)) ?? this.defaultLayout;
    try {
      this.storage.activateControls?.();
      this.writeFailed = false;
    } catch {
      // A recovered valid choice stays active if its controls-only backfill fails.
      this.writeFailed = true;
    }
  }

  apply(value: ControlLayout): void {
    if (!parseControlLayout(value)) throw new Error('Invalid control layout');
    this.explicit = true;
    this.active = value;
    try {
      this.storage.setItem(CONTROL_LAYOUT_KEY, value);
      this.writeFailed = false;
    } catch {
      this.writeFailed = true;
    }
  }
}

/** Called only after successful legacy progress migration, including marker early-return. */
export function controlsRecoveryStorage(cloud: SaveStorage, local: () => SaveStorage): SaveStorage {
  function legacy(): ControlLayout | null {
    try { return parseControlLayout(local().getItem(CONTROL_LAYOUT_KEY)); }
    catch { return null; }
  }
  return {
    getItem(key) {
      const value = cloud.getItem(key);
      return key === CONTROL_LAYOUT_KEY ? parseControlLayout(value) ?? legacy() : value;
    },
    setItem(key, value) { cloud.setItem(key, value); },
    activateControls() {
      // Re-read authority at activation; never overwrite a newer explicit SDK value.
      if (parseControlLayout(cloud.getItem(CONTROL_LAYOUT_KEY))) return;
      const value = legacy();
      if (value) cloud.setItem(CONTROL_LAYOUT_KEY, value);
    },
  };
}
