/** Two TEST owners' semantic contracts; neither is an EF public SPI. */
export interface ReviewSettings {
    readonly limit: number;
}
export interface QuotaSettings {
    readonly capacity: number;
    readonly queues: readonly string[];
}
/**
 * TEST semantic contract: title length uses JavaScript UTF-16 code units.
 * A title within limit produces null and does not invoke format. Otherwise the
 * finding is `Title length ${title.length} exceeds ${settings.limit}`; an optional
 * formatter receives it exactly once and its return value is the finding.
 * publishFinding invokes the supplied receiver once and returns its boolean.
 * Formatter/receiver exceptions propagate unchanged; neither operation retries.
 * Exports and callbacks are called without a caller-supplied receiver. Bound
 * methods and closures may retain their own implementation state.
 */
export interface ReviewPlugin {
    readonly review: (this: void, title: string, settings: ReviewSettings, format?: (this: void, finding: string) => string) => string | null;
    readonly publishFinding: (this: void, finding: string, receive: (this: void, finding: string) => boolean) => boolean;
}
/** TEST inputs have non-negative occupied <= capacity; free is capacity - occupied.
 * Admission requires a declared queue and occupied < capacity, without side effects.
 */
export interface QuotaPlugin {
    readonly admitQueue: (this: void, queue: string, occupied: number, settings: QuotaSettings) => {
        readonly allowed: boolean;
        readonly free: number;
    };
}
export declare function reviewSettings(value: unknown): value is ReviewSettings;
export declare function quotaSettings(value: unknown): value is QuotaSettings;
