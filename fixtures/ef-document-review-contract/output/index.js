const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export function reviewSettings(value) {
    return record(value) && Object.keys(value).length === 1 && Object.hasOwn(value, "limit") &&
        typeof value.limit === "number" && Number.isSafeInteger(value.limit) && value.limit >= 1 && value.limit <= 200;
}
export function quotaSettings(value) {
    return record(value) && Object.keys(value).length === 2 && Object.hasOwn(value, "capacity") &&
        Object.hasOwn(value, "queues") && typeof value.capacity === "number" &&
        Number.isSafeInteger(value.capacity) && value.capacity >= 1 && value.capacity <= 64 &&
        Array.isArray(value.queues) && value.queues.length >= 1 && value.queues.length <= 8 &&
        value.queues.every(queue => typeof queue === "string" && /^[a-z][a-z0-9-]{0,31}$/u.test(queue)) &&
        new Set(value.queues).size === value.queues.length;
}
