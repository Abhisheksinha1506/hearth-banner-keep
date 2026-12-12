// Minimal typed pub/sub event bus. Sim systems emit; UI/audio/AI subscribe.
// Kept dependency-free and synchronous — ordering is deterministic.

export type Handler<T = unknown> = (payload: T) => void;

export interface Events {
  'unit.moved': { id: number };
  'fog.revealed': { x: number; y: number };
  'world.generated': { seed: number; width: number; height: number };
  'game.speed': { multiplier: number };
}

export class EventBus {
  private handlers = new Map<keyof Events, Set<Handler<any>>>();

  on<K extends keyof Events>(event: K, fn: Handler<Events[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) { set = new Set(); this.handlers.set(event, set); }
    set.add(fn as Handler);
    return () => set!.delete(fn as Handler);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const fn of [...set]) (fn as Handler<Events[K]>)(payload);
  }
}
