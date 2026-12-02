/** Something with reminders changed: planners re-plan it. */
export interface SourceChange {
  type: 'event' | 'task';
  uid: string;
}

/**
 * Tiny synchronous publish/subscribe used to decouple services (e.g. events → reminder planner)
 * without circular constructor dependencies. A failing listener never breaks the publisher.
 */
export class ChangeBus {
  private readonly listeners = new Set<(change: SourceChange) => void>();

  constructor(private readonly onError: (error: unknown) => void) {}

  subscribe(listener: (change: SourceChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(change: SourceChange): void {
    for (const listener of this.listeners) {
      try {
        listener(change);
      } catch (error) {
        this.onError(error);
      }
    }
  }
}
