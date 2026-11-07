import worker from "../dist/server/index.js";

const defaultSynchronizedOrderId = "rpc-order-fulfill-concurrent";
let arrivals = 0;
let releaseBarrier;
let barrierReleased = false;
const preReadBarrier = new Promise((resolve) => {
  releaseBarrier = resolve;
});

async function waitUntilBothHandlersHaveRead() {
  arrivals += 1;
  if (arrivals === 2 && !barrierReleased) {
    barrierReleased = true;
    releaseBarrier();
  }
  if (arrivals > 2) {
    throw new Error("The isolated fulfillment pre-read barrier received more than two arrivals.");
  }

  let timeoutId;
  try {
    await Promise.race([
      preReadBarrier,
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(
          "Timed out waiting for both fulfillment handlers to complete their accepted-state pre-read.",
        )), 15000);
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

function wrapDatabase(database, synchronizedOrderId) {
  return new Proxy(database, {
    get(target, property) {
      const value = Reflect.get(target, property, target);
      if (property !== "prepare" || typeof value !== "function") {
        return typeof value === "function" ? value.bind(target) : value;
      }

      return (sql) => {
        const statement = value.call(target, sql);
        if (typeof sql !== "string" || !sql.includes("FROM orders WHERE id=? AND merchant_id=?")) {
          return statement;
        }

        return new Proxy(statement, {
          get(statementTarget, statementProperty) {
            const statementValue = Reflect.get(statementTarget, statementProperty, statementTarget);
            if (statementProperty !== "bind" || typeof statementValue !== "function") {
              return typeof statementValue === "function" ? statementValue.bind(statementTarget) : statementValue;
            }

            return (...parameters) => {
              const bound = statementValue.apply(statementTarget, parameters);
              if (parameters[0] !== synchronizedOrderId) return bound;

              return new Proxy(bound, {
                get(boundTarget, boundProperty) {
                  const boundValue = Reflect.get(boundTarget, boundProperty, boundTarget);
                  if (boundProperty !== "first" || typeof boundValue !== "function") {
                    return typeof boundValue === "function" ? boundValue.bind(boundTarget) : boundValue;
                  }

                  return async (...firstArguments) => {
                    // Both real D1 reads complete before either handler may continue
                    // into commission calculation and its atomic write batch.
                    const row = await boundValue.apply(boundTarget, firstArguments);
                    await waitUntilBothHandlersHaveRead();
                    return row;
                  };
                },
              });
            };
          },
        });
      };
    },
  });
}

export default {
  fetch(request, env, context) {
    const isolatedEnv = new Proxy(env, {
      get(target, property) {
        if (property === "DB") {
          const configuredOrderId = target.SWENETR_RPC_SYNCHRONIZED_ORDER_ID;
          const synchronizedOrderId = typeof configuredOrderId === "string" && configuredOrderId.trim()
            ? configuredOrderId
            : defaultSynchronizedOrderId;
          return wrapDatabase(target.DB, synchronizedOrderId);
        }
        return Reflect.get(target, property, target);
      },
    });
    return worker.fetch(request, isolatedEnv, context);
  },
};
