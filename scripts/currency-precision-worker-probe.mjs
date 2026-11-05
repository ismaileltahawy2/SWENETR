import { collectCurrencyPrecision } from "./currency-precision-runtime-cases.mjs";

export default {
  async fetch() {
    const versions = globalThis.process?.versions ?? {};
    return Response.json({
      runtime: "workerd-local",
      versions: {
        node: versions.node ?? null,
        icu: versions.icu ?? null,
        workerd: versions.workerd ?? null,
      },
      ...collectCurrencyPrecision(),
    });
  },
};
