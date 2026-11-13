/**
 * Safely snapshots JSON-shaped input without invoking getters or trusting
 * inherited properties. Used before validating task/approval objects that may
 * originate outside the trusted persistence boundary.
 */
export function snapshotPlainData(value: unknown): unknown {
  const active = new WeakSet<object>();
  let visited = 0;

  function copy(current: unknown, depth: number): unknown {
    if (current === null || typeof current === "string" ||
        typeof current === "boolean") {
      return current;
    }
    if (typeof current === "number") {
      if (!Number.isFinite(current)) {
        throw new TypeError("Non-finite numbers are not JSON data");
      }
      return current;
    }
    if (typeof current !== "object" || depth > 32) {
      throw new TypeError("Unsupported plain-data value");
    }

    visited += 1;
    if (visited > 4096 || active.has(current)) {
      throw new TypeError("Plain-data input exceeds snapshot limits or contains a cycle");
    }
    active.add(current);
    try {
      if (Array.isArray(current)) {
        if (Object.getPrototypeOf(current) !== Array.prototype) {
          throw new TypeError("Array prototype is not trusted");
        }
        const keys = Reflect.ownKeys(current);
        const lengthDescriptor = Object.getOwnPropertyDescriptor(current, "length");
        if (!lengthDescriptor || !("value" in lengthDescriptor) ||
            !Number.isSafeInteger(lengthDescriptor.value) ||
            lengthDescriptor.value < 0 || lengthDescriptor.value > 4096 ||
            keys.length !== lengthDescriptor.value + 1) {
          throw new TypeError("Array shape is not plain data");
        }

        const result: unknown[] = [];
        for (let index = 0; index < lengthDescriptor.value; index += 1) {
          const key = String(index);
          const descriptor = Object.getOwnPropertyDescriptor(current, key);
          if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
            throw new TypeError("Array contains a hole or accessor");
          }
          result.push(copy(descriptor.value, depth + 1));
        }
        for (const key of keys) {
          if (key !== "length" &&
              (typeof key !== "string" || !/^(0|[1-9][0-9]*)$/.test(key) ||
               Number(key) >= lengthDescriptor.value)) {
            throw new TypeError("Array contains an unsupported property");
          }
        }
        return result;
      }

      const prototype = Object.getPrototypeOf(current);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new TypeError("Object prototype is not trusted");
      }
      const keys = Reflect.ownKeys(current);
      if (keys.length > 128 || keys.some((key) => typeof key !== "string")) {
        throw new TypeError("Object keys exceed plain-data limits");
      }
      const result: Record<string, unknown> = Object.create(null);
      for (const key of keys as string[]) {
        const descriptor = Object.getOwnPropertyDescriptor(current, key);
        if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
          throw new TypeError("Object contains an accessor or hidden property");
        }
        result[key] = copy(descriptor.value, depth + 1);
      }
      return result;
    } finally {
      active.delete(current);
    }
  }

  try {
    return copy(value, 0);
  } catch {
    return null;
  }
}
