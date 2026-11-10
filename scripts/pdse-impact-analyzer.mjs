import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DOMAINS = new Set([
  "governance", "architecture", "finance", "commerce_backend", "data_schema",
  "api_contracts", "design_system", "ui", "ux_journeys", "security",
  "testing", "integrations", "documentation", "release",
]);
const RISK_TIERS = new Set(["R0", "R1", "R2", "R3", "R4"]);
const APPROVAL_STATES = new Set(["proposed", "owner_approved", "superseded", "rejected"]);
const SENSITIVE_ACTIONS = new Set([
  "financial_policy", "eligibility_or_attribution", "ledger_or_reversal",
  "currency_activation", "reserve_release", "settlement_or_payout", "legal_terms",
  "production_data", "secrets_or_access", "merge", "deployment", "public_exposure",
]);

const WORKSTREAMS = {
  GOV: { title: "Governance and decision registry", risk: "R0" },
  ARC: { title: "Architecture and shared contracts", risk: "R1" },
  FIN: { title: "Finance and accounting contract review", risk: "R3" },
  DB: { title: "Data schema and migration design", risk: "R2" },
  BE: { title: "Backend and persistence", risk: "R2" },
  API: { title: "API and event contracts", risk: "R2" },
  DSN: { title: "Design system", risk: "R1" },
  UX: { title: "UX journeys and interaction states", risk: "R1" },
  UI: { title: "UI implementation", risk: "R1" },
  SEC: { title: "Security and authorization review", risk: "R3" },
  EXT: { title: "External integration adapters", risk: "R2" },
  QA: { title: "Test impact and verification plan", risk: "R1" },
  DOC: { title: "Documentation and execution register", risk: "R0" },
  REL: { title: "Release readiness assessment", risk: "R4" },
  INT: { title: "Integration and evidence gate", risk: "R2" },
};

const DOMAIN_TO_WORKSTREAMS = {
  governance: ["GOV"],
  architecture: ["ARC"],
  finance: ["FIN"],
  commerce_backend: ["BE"],
  data_schema: ["DB"],
  api_contracts: ["API"],
  design_system: ["DSN"],
  ui: ["UI"],
  ux_journeys: ["UX"],
  security: ["SEC"],
  testing: ["QA"],
  integrations: ["EXT"],
  documentation: ["DOC"],
  release: ["REL"],
};

const UI_SURFACES = {
  storefront: {
    path: "src/routes/index.tsx",
    label: "Storefront and customer checkout",
    evidence: "confirmed monetary consumer",
  },
  merchant_dashboard: {
    path: "src/routes/dashboard.tsx",
    label: "Merchant product and order dashboard",
    evidence: "confirmed monetary consumer",
  },
  owner_developer_dashboard: {
    path: "src/routes/developer.tsx",
    label: "Owner/developer accounting controls",
    evidence: "confirmed owner-only monetary consumer",
  },
  login: {
    path: "src/routes/login.tsx",
    label: "Authentication entry",
    evidence: "confirmed authentication surface",
  },
  shared_design_system: {
    path: "src/styles.css",
    label: "Shared visual tokens and responsive styling",
    evidence: "shared styling surface",
  },
};

const DOMAIN_TO_SURFACES = {
  finance: ["storefront", "merchant_dashboard", "owner_developer_dashboard"],
  commerce_backend: ["storefront", "merchant_dashboard"],
  data_schema: ["storefront", "merchant_dashboard", "owner_developer_dashboard"],
  api_contracts: ["storefront", "merchant_dashboard", "owner_developer_dashboard"],
  design_system: ["shared_design_system"],
  security: ["login", "merchant_dashboard", "owner_developer_dashboard"],
};

const DOMAIN_TO_JOURNEYS = {
  finance: ["customer_checkout", "merchant_order_management", "owner_accounting_review"],
  commerce_backend: ["customer_browse_and_order", "merchant_inventory_and_fulfillment"],
  ux_journeys: ["customer_browse_and_order", "customer_checkout", "merchant_order_management", "owner_accounting_review"],
  security: ["authentication_and_session", "role_gated_merchant_controls", "owner_only_accounting_access"],
};

const JOURNEY_REVIEW_CHECKS = {
  customer_browse_and_order: ["product identity and listed price remain authoritative", "stock and stale-product states are explicit", "order retry and confirmation states are recoverable"],
  customer_checkout: ["merchant-listed price and commission remain separate", "currency precision comes from the immutable order contract", "loading, rejection, pending and confirmed states are distinguishable"],
  merchant_order_management: ["merchant ownership is enforced server-side", "stock, fulfillment, cancellation and reroute states are explicit", "sales totals do not combine incompatible currencies"],
  merchant_inventory_and_fulfillment: ["stock reservation and restoration are visible and consistent", "stockout reroute limits and notification states are explicit"],
  owner_accounting_review: ["ledger family and currency context remain visible", "held, eligible, reversed and blocked states are not conflated", "owner-only access and audit evidence are explicit"],
  authentication_and_session: ["session expiry and recovery are explicit", "role changes are reflected in protected routes"],
  role_gated_merchant_controls: ["merchant permissions are checked server-side", "unauthorized and unavailable states are explicit"],
  owner_only_accounting_access: ["owner authorization is verified server-side", "private ledger and surplus data never enter public DTOs"],
};

function unique(values) {
  return [...new Set(values)];
}

export function validateChangeManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return ["Manifest must be a JSON object"];
  }
  const required = [
    "change_id", "title", "source", "approval", "created_at", "scope",
    "domains", "risk_tier", "dependencies", "acceptance",
  ];
  for (const key of required) {
    if (!(key in manifest)) errors.push(`Missing required field: ${key}`);
  }
  if (typeof manifest.change_id !== "string" || !/^SWN-[0-9]{8}-[A-Z0-9-]{3,32}$/.test(manifest.change_id)) {
    errors.push("change_id must match SWN-YYYYMMDD-IDENTIFIER");
  }
  if (typeof manifest.title !== "string" || manifest.title.trim().length < 5) {
    errors.push("title must contain at least five non-whitespace characters");
  }
  if (!manifest.source || typeof manifest.source !== "object" ||
      !["owner_request", "approved_decision", "defect", "external_requirement"].includes(manifest.source.kind) ||
      typeof manifest.source.reference !== "string" || !manifest.source.reference.trim()) {
    errors.push("source must include a supported kind and non-empty reference");
  }
  if (!manifest.approval || !APPROVAL_STATES.has(manifest.approval.status)) {
    errors.push("approval.status must be a supported approval state");
  } else if (manifest.approval.status === "owner_approved" &&
      (typeof manifest.approval.approved_by !== "string" || !manifest.approval.approved_by.trim())) {
    errors.push("owner_approved manifests must identify approved_by");
  }
  if (!Array.isArray(manifest.domains) || manifest.domains.length === 0) {
    errors.push("domains must be a non-empty array");
  } else {
    for (const domain of manifest.domains) {
      if (!DOMAINS.has(domain)) errors.push(`Unsupported domain: ${String(domain)}`);
    }
    if (unique(manifest.domains).length !== manifest.domains.length) {
      errors.push("domains must not contain duplicates");
    }
  }
  if (!RISK_TIERS.has(manifest.risk_tier)) errors.push("risk_tier must be R0, R1, R2, R3 or R4");
  if (!Array.isArray(manifest.dependencies) ||
      manifest.dependencies.some((dependency) => typeof dependency !== "string" || !dependency.trim())) {
    errors.push("dependencies must be an array of non-empty strings");
  }
  if (!Array.isArray(manifest.acceptance) || manifest.acceptance.length === 0 ||
      manifest.acceptance.some((criterion) => typeof criterion !== "string" || !criterion.trim())) {
    errors.push("acceptance must contain at least one non-empty criterion");
  }
  if (manifest.sensitive_actions !== undefined &&
      (!Array.isArray(manifest.sensitive_actions) ||
       manifest.sensitive_actions.some((action) => !SENSITIVE_ACTIONS.has(action)))) {
    errors.push("sensitive_actions contains an unsupported action");
  }
  return errors;
}

function buildWorkstreamNodes(manifest) {
  const selected = new Set(["GOV", "ARC", "QA", "DOC", "INT"]);
  for (const domain of manifest.domains) {
    for (const id of DOMAIN_TO_WORKSTREAMS[domain] ?? []) selected.add(id);
  }
  if (selected.has("FIN")) selected.add("DB");
  if (selected.has("BE")) selected.add("API");
  if (selected.has("UI")) {
    selected.add("DSN");
    selected.add("UX");
    selected.add("API");
  }
  if (selected.has("EXT")) {
    selected.add("API");
    selected.add("SEC");
  }
  if (manifest.risk_tier === "R3" || manifest.risk_tier === "R4" ||
      (manifest.sensitive_actions?.length ?? 0) > 0) selected.add("SEC");
  if (manifest.risk_tier === "R4" || manifest.domains.includes("release")) selected.add("REL");

  const dependencies = {
    GOV: [],
    ARC: ["GOV"],
    FIN: ["ARC"],
    DB: ["ARC", ...(selected.has("FIN") ? ["FIN"] : [])],
    BE: ["ARC", ...(selected.has("FIN") ? ["FIN"] : []), ...(selected.has("DB") ? ["DB"] : [])],
    API: ["ARC", ...(selected.has("BE") ? ["BE"] : [])],
    DSN: ["ARC"],
    UX: ["ARC"],
    UI: ["API", "DSN", "UX"],
    SEC: ["ARC", ...(selected.has("BE") ? ["BE"] : []), ...(selected.has("API") ? ["API"] : [])],
    EXT: ["API", "SEC"],
    QA: [...selected].filter((id) => !["GOV", "QA", "DOC", "INT", "REL"].includes(id)),
    DOC: ["GOV", "ARC"],
    REL: [...selected].filter((id) => !["REL", "INT"].includes(id)),
    INT: [...selected].filter((id) => id !== "INT"),
  };

  return new Map([...selected].sort().map((id) => [
    id,
    {
      id,
      title: WORKSTREAMS[id].title,
      risk: WORKSTREAMS[id].risk,
      dependencies: unique((dependencies[id] ?? []).filter((dependency) => selected.has(dependency))).sort(),
    },
  ]));
}

export function topologicalLayers(nodes) {
  const remaining = new Map([...nodes].map(([id, node]) => [id, new Set(node.dependencies)]));
  const layers = [];
  const completed = new Set();
  while (remaining.size > 0) {
    const ready = [...remaining.entries()]
      .filter(([, dependencies]) => [...dependencies].every((dependency) => completed.has(dependency)))
      .map(([id]) => id)
      .sort();
    if (ready.length === 0) {
      const blocked = [...remaining.entries()].map(([id, dependencies]) => ({
        id,
        waitingFor: [...dependencies].filter((dependency) => !completed.has(dependency)).sort(),
      }));
      throw new Error(`Dependency cycle or unknown dependency: ${JSON.stringify(blocked)}`);
    }
    layers.push(ready);
    for (const id of ready) {
      completed.add(id);
      remaining.delete(id);
    }
  }
  return layers;
}

function deriveSurfaceImpacts(manifest) {
  const surfaceIds = new Set();
  const journeyIds = new Set();
  const unmappedDomains = [];
  for (const domain of manifest.domains) {
    const mappedSurfaces = DOMAIN_TO_SURFACES[domain] ?? [];
    const mappedJourneys = DOMAIN_TO_JOURNEYS[domain] ?? [];
    for (const id of mappedSurfaces) surfaceIds.add(id);
    for (const id of mappedJourneys) journeyIds.add(id);
    if (mappedSurfaces.length === 0 && mappedJourneys.length === 0) {
      unmappedDomains.push(domain);
    }
  }
  return {
    mode: "review-only",
    screens: [...surfaceIds].sort().map((id) => ({ id, ...UI_SURFACES[id] })),
    journeys: [...journeyIds].sort().map((id) => ({
      id,
      required_review_checks: JOURNEY_REVIEW_CHECKS[id] ?? [],
    })),
    unmapped_domains: unmappedDomains.sort(),
    implementation_authorized: false,
  };
}

export function buildImpactPlan(manifest) {
  const errors = validateChangeManifest(manifest);
  if (errors.length > 0) throw new Error(`Invalid change manifest:\n- ${errors.join("\n- ")}`);

  const terminalApproval = ["superseded", "rejected"].includes(manifest.approval.status);
  const nodes = terminalApproval ? new Map() : buildWorkstreamNodes(manifest);
  const batches = topologicalLayers(nodes).map((ids, index) => ({
    batch: index + 1,
    parallel: ids.length > 1,
    workstreams: ids.map((id) => nodes.get(id)),
  }));
  const sensitiveActions = unique(manifest.sensitive_actions ?? []).sort();
  const approvalRequired = manifest.approval.status !== "owner_approved";
  const humanGates = [];
  if (approvalRequired) humanGates.push("Owner approval is not recorded for this change.");
  if (terminalApproval) humanGates.push(`Manifest status is ${manifest.approval.status}; no work packages are generated.`);
  if (manifest.risk_tier === "R3" || manifest.risk_tier === "R4") {
    humanGates.push(`Risk tier ${manifest.risk_tier} requires explicit human authorization and independent review.`);
  }
  if (sensitiveActions.length > 0) {
    humanGates.push(`Sensitive actions require separate owner authorization: ${sensitiveActions.join(", ")}.`);
  }

  return {
    engine: "SWENETR-PDSE",
    analyzer_version: "0.1.0",
    mode: "read-only-dry-run",
    change_id: manifest.change_id,
    title: manifest.title,
    risk_tier: manifest.risk_tier,
    approval_status: manifest.approval.status,
    impacted_domains: [...manifest.domains].sort(),
    workstream_count: nodes.size,
    parallel_batches: batches,
    surface_impacts: deriveSurfaceImpacts(manifest),
    human_gates: humanGates,
    execution_authorized: false,
    write_operations: false,
    warnings: [
      "This report proposes work packages only; it does not create branches, edit files, run migrations, or execute tasks.",
      "The built-in manifest checks cover the analyzer's required subset; full JSON Schema conformance remains a separate validation gate.",
    ],
  };
}

function main() {
  const manifestArg = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
  if (!manifestArg) {
    process.stderr.write("Usage: node scripts/pdse-impact-analyzer.mjs <change-manifest.json>\n");
    process.exitCode = 2;
    return;
  }
  const manifestPath = resolve(process.cwd(), manifestArg);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    process.stderr.write(`Unable to read/parse manifest: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }
  try {
    process.stdout.write(`${JSON.stringify(buildImpactPlan(manifest), null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
