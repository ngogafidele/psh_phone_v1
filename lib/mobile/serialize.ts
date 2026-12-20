/**
 * JSON for the phone. Dates become ISO strings and Prisma decimals their text
 * (both through their own toJSON); BigInt, which JSON cannot hold, becomes a
 * number when it fits and its text otherwise. Maps and Sets become plain
 * objects and arrays, since some query helpers return them.
 */
export function toJsonText(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === "bigint") {
      return item <= BigInt(Number.MAX_SAFE_INTEGER) && item >= BigInt(Number.MIN_SAFE_INTEGER)
        ? Number(item)
        : item.toString();
    }

    if (item instanceof Map) {
      return Object.fromEntries(item);
    }

    if (item instanceof Set) {
      return [...item];
    }

    return item;
  });
}
