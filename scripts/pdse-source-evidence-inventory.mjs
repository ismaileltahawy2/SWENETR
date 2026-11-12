import { createHash } from "node:crypto";
import { builtinModules } from "node:module";
import ts from "typescript";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOTS = ["schemas", "src", "packages", "scripts", "migrations", "drizzle", "tests", "docs"];
const INCLUDED_EXTENSIONS = new Set([".json", ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".sql", ".md"]);
const MODULE_SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);
const EXCLUDED_DIRECTORIES = new Set([".git", "node_modules", "dist", "build", "coverage", "vendor"]);
const MAX_FILE_BYTES = 1_000_000;
const CONSUMER_IDS = new Set(["GOV", "ARC", "FIN", "DB", "BE", "API", "DSN", "UX", "UI", "SEC", "EXT", "QA", "DOC", "REL", "INT"]);
const BUILTIN_MODULES = new Set([...builtinModules, ...builtinModules.map((name) => `node:${name.replace(/^node:/, "")}`)]);
const MODULE_REFERENCE_KINDS = ["import", "import_type", "export", "export_type", "import_type_query", "import_equals", "require_call", "dynamic_import"];
const MODULE_REFERENCE_RESOLUTIONS = ["resolved", "relative_specifier_unresolved", "path_alias_unresolved", "runtime_alias_unresolved", "external_package_unresolved", "builtin_module"];

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function toPosixPath(value) {
  return value.split(sep).join("/");
}

function extractIdentifiers(content) {
  const patterns = [
    { field: "contract_id", expression: /["']contract_id["']\s*:\s*["']([^"'\s]+)["']/g },
    { field: "contractId", expression: /["']contractId["']\s*:\s*["']([^"'\s]+)["']/g },
    { field: "registry_id", expression: /["']registry_id["']\s*:\s*["']([^"'\s]+)["']/g },
    { field: "$id", expression: /["']\$id["']\s*:\s*["']([^"'\s]+)["']/g },
  ];
  const found = [];
  for (const { field, expression } of patterns) {
    for (const match of content.matchAll(expression)) {
      const value = match[1];
      if (field === "$id" && !/(contract|pdse|swenetr)/i.test(value)) continue;
      const prefix = content.slice(0, match.index);
      const line = prefix.split("\n").length;
      const column = match.index - prefix.lastIndexOf("\n");
      found.push({ field, value, offset: match.index, line, column });
    }
  }
  found.sort((a, b) => a.offset - b.offset || a.field.localeCompare(b.field) || a.value.localeCompare(b.value));
  return found.map(({ field, value, line, column }) => ({ field, value, line, column }));
}

function extractConsumerMarkers(content) {
  const expression = /["']consumer_id["']\s*:\s*["']([^"'\s]+)["']/g;
  const found = [];
  for (const match of content.matchAll(expression)) {
    if (!CONSUMER_IDS.has(match[1])) continue;
    const prefix = content.slice(0, match.index);
    found.push({
      consumer_id: match[1],
      line: prefix.split("\n").length,
      column: match.index - prefix.lastIndexOf("\n"),
    });
  }
  return found;
}

function resolveRelativeModule(specifier, sourcePath, repositoryRoot, compilerOptions) {
  const resolverOptions = {
    ...compilerOptions,
    allowJs: true,
    preserveSymlinks: true,
  };
  const resolved = ts.resolveModuleName(specifier, sourcePath, resolverOptions, ts.sys).resolvedModule;
  if (!resolved) return { resolution: "relative_specifier_unresolved", target_path: null };

  const target = resolve(resolved.resolvedFileName);
  if (target !== repositoryRoot && !target.startsWith(repositoryRoot + sep)) {
    return { resolution: "relative_specifier_unresolved", target_path: null };
  }
  if (pathTraversesSymlink(target, repositoryRoot)) {
    return { resolution: "relative_specifier_unresolved", target_path: null };
  }
  let actualTarget;
  try {
    actualTarget = realpathSync(target);
  } catch {
    return { resolution: "relative_specifier_unresolved", target_path: null };
  }
  if (actualTarget !== repositoryRoot && !actualTarget.startsWith(repositoryRoot + sep)) {
    return { resolution: "relative_specifier_unresolved", target_path: null };
  }
  return {
    resolution: "resolved",
    target_path: toPosixPath(relative(repositoryRoot, target)),
  };
}

function loadCompilerOptions(repositoryRoot) {
  const configPath = resolve(repositoryRoot, "tsconfig.json");
  try {
    if (lstatSync(configPath).isSymbolicLink()) {
      throw new Error("tsconfig.json must not be a symbolic link");
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (!existsSync(configPath)) {
    return addWorkspacePackageExportPaths(repositoryRoot, {
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      resolveJsonModule: true,
      allowJs: true,
    });
  }
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    throw new Error(ts.flattenDiagnosticMessageText(configFile.error.messageText, "\\n"));
  }
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, repositoryRoot, {}, configPath);
  if (parsed.errors.length > 0) {
    throw new Error(parsed.errors.map((error) => ts.flattenDiagnosticMessageText(error.messageText, "\\n")).join("\\n"));
  }
  return addWorkspacePackageExportPaths(repositoryRoot, parsed.options);
}

function addWorkspacePackageExportPaths(repositoryRoot, compilerOptions) {
  const packagesRoot = resolve(repositoryRoot, "packages");
  if (!existsSync(packagesRoot) || lstatSync(packagesRoot).isSymbolicLink()) return compilerOptions;
  const paths = { ...(compilerOptions.paths ?? {}) };
  const baseDirectory = compilerOptions.baseUrl ? resolve(repositoryRoot, compilerOptions.baseUrl) : repositoryRoot;

  for (const entry of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const packageDirectory = resolve(packagesRoot, entry.name);
    if (lstatSync(packageDirectory).isSymbolicLink()) continue;
    const manifestPath = resolve(packageDirectory, "package.json");
    if (!existsSync(manifestPath) || lstatSync(manifestPath).isSymbolicLink()) continue;

    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    } catch {
      continue;
    }
    if (typeof manifest.name !== "string" || !manifest.name.trim() || !manifest.exports) continue;

    const exportEntries = typeof manifest.exports === "string"
      ? [[".", manifest.exports]]
      : Object.entries(manifest.exports).filter(([key, target]) =>
          key.startsWith(".") && typeof target === "string");
    for (const [exportKey, exportTarget] of exportEntries) {
      if (!exportTarget.startsWith("./")) continue;
      const absoluteTarget = resolve(packageDirectory, exportTarget);
      if (absoluteTarget !== packageDirectory && !absoluteTarget.startsWith(packageDirectory + sep)) continue;
      const aliasKey = exportKey === "."
        ? manifest.name
        : exportKey === "./*"
          ? `${manifest.name}/*`
          : exportKey.startsWith("./")
            ? `${manifest.name}/${exportKey.slice(2)}`
            : null;
      if (!aliasKey || Object.hasOwn(paths, aliasKey)) continue;
      const targetPattern = toPosixPath(relative(baseDirectory, absoluteTarget));
      paths[aliasKey] = [targetPattern];
    }
  }

  return { ...compilerOptions, paths };
}

function matchesPathAlias(specifier, compilerOptions) {
  const paths = compilerOptions.paths ?? {};
  return Object.keys(paths).some((pattern) => {
    const wildcard = pattern.indexOf("*");
    if (wildcard < 0) return specifier === pattern;
    const prefix = pattern.slice(0, wildcard);
    const suffix = pattern.slice(wildcard + 1);
    return specifier.startsWith(prefix) && specifier.endsWith(suffix) &&
      specifier.length >= prefix.length + suffix.length;
  });
}

function resolvePathAlias(specifier, sourcePath, repositoryRoot, compilerOptions) {
  if (!matchesPathAlias(specifier, compilerOptions)) return null;
  const resolved = ts.resolveModuleName(specifier, sourcePath, { ...compilerOptions, allowJs: true, preserveSymlinks: true }, ts.sys).resolvedModule;
  if (!resolved) return { resolution: "path_alias_unresolved", target_path: null };
  const target = resolve(resolved.resolvedFileName);
  if (target !== repositoryRoot && !target.startsWith(repositoryRoot + sep)) {
    return { resolution: "path_alias_unresolved", target_path: null };
  }
  if (pathTraversesSymlink(target, repositoryRoot)) {
    return { resolution: "path_alias_unresolved", target_path: null };
  }
  return {
    resolution: "resolved",
    target_path: toPosixPath(relative(repositoryRoot, target)),
  };
}

function extractModuleReferences(content, sourcePath, repositoryRoot, compilerOptions) {
  const extension = sourcePath.slice(sourcePath.lastIndexOf(".")).toLowerCase();
  if (!MODULE_SOURCE_EXTENSIONS.has(extension)) return [];
  const scriptKind = extension === ".tsx" || extension === ".jsx"
    ? ts.ScriptKind.TSX
    : extension === ".js" || extension === ".mjs" || extension === ".cjs"
      ? ts.ScriptKind.JS
      : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(sourcePath, content, ts.ScriptTarget.Latest, true, scriptKind);
  const found = [];

  function recordModuleSpecifier(moduleSpecifier, kind) {
    if (!moduleSpecifier || !ts.isStringLiteralLike(moduleSpecifier)) return;
    const specifier = moduleSpecifier.text;
    const isRelative = specifier.startsWith("./") || specifier.startsWith("../");
    const isConfiguredAlias = matchesPathAlias(specifier, compilerOptions);
    let resolution;
    if (isRelative) {
      resolution = resolveRelativeModule(specifier, sourcePath, repositoryRoot, compilerOptions);
    } else if (isConfiguredAlias) {
      resolution = resolvePathAlias(specifier, sourcePath, repositoryRoot, compilerOptions);
    } else if (specifier.startsWith("@/") || specifier.startsWith("~/")) {
      resolution = { resolution: "runtime_alias_unresolved", target_path: null };
    } else if (BUILTIN_MODULES.has(specifier)) {
      resolution = { resolution: "builtin_module", target_path: null };
    } else {
      resolution = { resolution: "external_package_unresolved", target_path: null };
    }
    const position = sourceFile.getLineAndCharacterOfPosition(moduleSpecifier.getStart(sourceFile));
    found.push({
      specifier,
      kind,
      line: position.line + 1,
      column: position.character + 1,
      ...resolution,
    });
  }

  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const namedImports = clause?.namedBindings && ts.isNamedImports(clause.namedBindings)
        ? clause.namedBindings.elements
        : [];
      const typeOnly = Boolean(clause?.isTypeOnly) ||
        (namedImports.length > 0 && namedImports.every((element) => element.isTypeOnly));
      recordModuleSpecifier(node.moduleSpecifier, typeOnly ? "import_type" : "import");
    } else if (ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)) {
      recordModuleSpecifier(node.moduleReference.expression, "import_equals");
    } else if (ts.isExportDeclaration(node)) {
      recordModuleSpecifier(node.moduleSpecifier, node.isTypeOnly ? "export_type" : "export");
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      recordModuleSpecifier(node.argument.literal, "import_type_query");
    } else if (ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length >= 1) {
      recordModuleSpecifier(node.arguments[0], "dynamic_import");
    } else if (ts.isCallExpression(node) &&
      ((ts.isIdentifier(node.expression) && node.expression.text === "require") ||
        (ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === "module" &&
          node.expression.name.text === "require")) &&
      node.arguments.length === 1) {
      recordModuleSpecifier(node.arguments[0], "require_call");
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  found.sort((a, b) =>
    a.line - b.line || a.column - b.column || a.specifier.localeCompare(b.specifier) || a.kind.localeCompare(b.kind)
  );
  return found;
}

function pathTraversesSymlink(candidatePath, repositoryRoot) {
  let current = resolve(candidatePath);
  while (current !== repositoryRoot && current.startsWith(repositoryRoot + sep)) {
    try {
      if (lstatSync(current).isSymbolicLink()) return true;
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "ENOTDIR") return true;
    }
    current = resolve(current, "..");
  }
  return false;
}

function walk(directory, repositoryRoot, files, compilerOptions, seenPaths) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return;
    throw error;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const absolutePath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRECTORIES.has(entry.name)) walk(absolutePath, repositoryRoot, files, compilerOptions, seenPaths);
      continue;
    }
    if (!entry.isFile()) continue;
    const extension = entry.name.slice(entry.name.lastIndexOf("."));
    if (!INCLUDED_EXTENSIONS.has(extension)) continue;
    const stat = statSync(absolutePath);
    if (stat.size > MAX_FILE_BYTES) continue;
    const bytes = readFileSync(absolutePath);
    const content = bytes.toString("utf8");
    const identifiers = extractIdentifiers(content);
    const consumer_markers = extractConsumerMarkers(content);
    const module_references = extractModuleReferences(content, absolutePath, repositoryRoot, compilerOptions);
    if (identifiers.length === 0 && consumer_markers.length === 0 && module_references.length === 0) continue;
    const path = toPosixPath(relative(repositoryRoot, absolutePath));
    if (seenPaths.has(path)) continue;
    seenPaths.add(path);
    files.push({
      path,
      sha256: sha256(bytes),
      bytes: stat.size,
      identifiers,
      consumer_markers,
      module_references,
    });
  }
}

function collectReachableIdentifierCandidates(files) {
  const byPath = new Map(files.map((file) => [file.path, file]));
  for (const origin of files) {
    const queue = [];
    const queued = new Set([origin.path]);
    const initialTargets = origin.module_references
      .filter((reference) => reference.resolution === "resolved" && reference.target_path)
      .map((reference) => reference.target_path)
      .sort((a, b) => a.localeCompare(b));
    for (const targetPath of initialTargets) {
      if (queued.has(targetPath)) continue;
      queued.add(targetPath);
      queue.push({ path: targetPath, chain: [targetPath] });
    }
    const candidates = [];
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const current = queue[cursor];
      const target = byPath.get(current.path);
      if (!target) continue;
      for (const identifier of target.identifiers) {
        candidates.push({
          source_path: target.path,
          field: identifier.field,
          value: identifier.value,
          module_chain: current.chain,
        });
      }
      const nextTargets = target.module_references
        .filter((reference) => reference.resolution === "resolved" && reference.target_path)
        .map((reference) => reference.target_path)
        .sort((a, b) => a.localeCompare(b));
      for (const targetPath of nextTargets) {
        if (queued.has(targetPath)) continue;
        queued.add(targetPath);
        queue.push({ path: targetPath, chain: [...current.chain, targetPath] });
      }
    }
    candidates.sort((a, b) =>
      a.source_path.localeCompare(b.source_path) ||
      a.field.localeCompare(b.field) ||
      a.value.localeCompare(b.value) ||
      a.module_chain.join("\\0").localeCompare(b.module_chain.join("\\0"))
    );
    origin.reachable_identifier_candidates = candidates;
  }
}

/**
 * Read-only discovery of exact contract/registry identifiers present in source.
 * Results are evidence candidates only and must never be promoted to consumer
 * prerequisites or review approvals automatically.
 */
export function collectSourceEvidence({ repositoryRoot, roots = DEFAULT_ROOTS }) {
  const root = realpathSync(resolve(repositoryRoot));
  if (!Array.isArray(roots)) throw new TypeError("Scan roots must be an array");
  const rootCandidates = new Map();
  for (const candidate of roots) {
    if (typeof candidate !== "string" || !candidate.trim()) {
      throw new TypeError("Every scan root must be a non-empty relative path");
    }
    const directory = resolve(root, candidate);
    if (directory !== root && !directory.startsWith(root + sep)) {
      throw new Error(`Scan root escapes repository root: ${candidate}`);
    }
    if (pathTraversesSymlink(directory, root)) {
      throw new Error(`Scan root traverses a symbolic link: ${candidate}`);
    }
    let actualDirectory;
    try {
      actualDirectory = realpathSync(directory);
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") continue;
      throw error;
    }
    if (actualDirectory !== root && !actualDirectory.startsWith(root + sep)) {
      throw new Error(`Scan root resolves outside repository root: ${candidate}`);
    }
    const normalizedPath = toPosixPath(relative(root, directory)) || ".";
    if (normalizedPath !== "." && normalizedPath.split("/").some((part) => EXCLUDED_DIRECTORIES.has(part))) {
      continue;
    }
    rootCandidates.set(normalizedPath, directory);
  }
  const orderedRootPaths = [...rootCandidates.keys()].sort((a, b) => a.localeCompare(b));
  const scanRoots = orderedRootPaths.filter((candidate) =>
    !orderedRootPaths.some((parent) =>
      parent !== candidate && (parent === "." || candidate.startsWith(parent + "/"))
    )
  );
  const files = [];
  const seenPaths = new Set();
  const compilerOptions = loadCompilerOptions(root);
  for (const candidate of scanRoots) {
    walk(rootCandidates.get(candidate), root, files, compilerOptions, seenPaths);
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  const identifierCount = files.reduce((sum, file) => sum + file.identifiers.length, 0);
  const consumerMarkerCount = files.reduce((sum, file) => sum + file.consumer_markers.length, 0);
  const moduleReferenceCount = files.reduce((sum, file) => sum + file.module_references.length, 0);
  const resolvedModuleReferenceCount = files.reduce((sum, file) =>
    sum + file.module_references.filter((reference) => reference.resolution === "resolved").length, 0);
  const unresolvedModuleReferenceCount = files.reduce((sum, file) =>
    sum + file.module_references.filter((reference) => reference.resolution.endsWith("_unresolved")).length, 0);
  const externalModuleReferenceCount = files.reduce((sum, file) =>
    sum + file.module_references.filter((reference) => reference.resolution === "external_package_unresolved").length, 0);
  const builtinModuleReferenceCount = files.reduce((sum, file) =>
    sum + file.module_references.filter((reference) => reference.resolution === "builtin_module").length, 0);
  const moduleReferenceKindSummary = MODULE_REFERENCE_KINDS.map((kind) => ({
    kind,
    references: files.reduce((sum, file) =>
      sum + file.module_references.filter((reference) => reference.kind === kind).length, 0),
  }));
  const moduleReferenceResolutionSummary = MODULE_REFERENCE_RESOLUTIONS.map((resolution) => ({
    resolution,
    references: files.reduce((sum, file) =>
      sum + file.module_references.filter((reference) => reference.resolution === resolution).length, 0),
  }));
  collectReachableIdentifierCandidates(files);
  const reachableIdentifierCandidatesFound = files.reduce((sum, file) =>
    sum + file.reachable_identifier_candidates.length, 0);
  const filesWithReachableIdentifiers = files.filter((file) =>
    file.reachable_identifier_candidates.length > 0).length;
  const consumerMarkerSummary = [...CONSUMER_IDS].sort().map((consumer_id) => ({
    consumer_id,
    sightings: files.reduce((sum, file) =>
      sum + file.consumer_markers.filter((marker) => marker.consumer_id === consumer_id).length, 0),
  }));
  return {
    inventory_id: "PDSE-SOURCE-EVIDENCE-INVENTORY",
    version: "1.8.0",
    mode: "read_only_discovery",
    consumer_assignment: "not_performed",
    review_state: "evidence_pending_owner_review",
    implementation_authorized: false,
    scanned_roots: scanRoots,
    files_scanned_with_evidence: files.length,
    identifiers_found: identifierCount,
    consumer_markers_found: consumerMarkerCount,
    consumer_marker_summary: consumerMarkerSummary,
    module_references_found: moduleReferenceCount,
    resolved_module_references: resolvedModuleReferenceCount,
    unresolved_module_references: unresolvedModuleReferenceCount,
    external_module_references: externalModuleReferenceCount,
    builtin_module_references: builtinModuleReferenceCount,
    module_reference_kind_summary: moduleReferenceKindSummary,
    module_reference_resolution_summary: moduleReferenceResolutionSummary,
    reachable_identifier_candidates_found: reachableIdentifierCandidatesFound,
    files_with_reachable_identifiers: filesWithReachableIdentifiers,
    files,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const inventory = collectSourceEvidence({ repositoryRoot });
  process.stdout.write(`${JSON.stringify(inventory, null, 2)}\n`);
}
