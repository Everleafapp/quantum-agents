/** JSON with bigints as decimal strings. */
export const toJson = (x: unknown): string => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);
export const plain = <T = unknown>(x: unknown): T => JSON.parse(toJson(x)) as T;
