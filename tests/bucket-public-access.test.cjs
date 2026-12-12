const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");

const loadTypeScriptModule = (filename) => {
  const source = fs.readFileSync(filename, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
    fileName: filename,
  });
  const loadedModule = { exports: {} };
  const compile = new Function(
    "exports",
    "require",
    "module",
    "__filename",
    "__dirname",
    outputText
  );
  compile(
    loadedModule.exports,
    require,
    loadedModule,
    filename,
    path.dirname(filename)
  );
  return loadedModule.exports;
};

const { getBucketAccessState } = loadTypeScriptModule(
  path.join(root, "shared/bucket-access.ts")
);

test("complete domain records without an enabled domain are private", () => {
  assert.equal(
    getBucketAccessState({
      name: "private",
      domains: {
        managed: { enabled: false, domain: "pub-example.r2.dev" },
        custom: { domains: [] },
      },
    }),
    "private"
  );
});

test("an enabled managed domain makes a bucket public", () => {
  assert.equal(
    getBucketAccessState({
      name: "public",
      domains: { managed: { enabled: true, domain: "pub-example.r2.dev" } },
    }),
    "public"
  );
});

test("an enabled custom domain makes a bucket public without r2.dev access", () => {
  assert.equal(
    getBucketAccessState({
      name: "custom",
      domains: {
        managed: { enabled: false, domain: "pub-example.r2.dev" },
        custom: {
          domains: [
            { domain: "disabled.example.com", enabled: false },
            { domain: "assets.example.com", enabled: true },
          ],
        },
      },
    }),
    "public"
  );
});

test("missing domain records make the access state unknown", () => {
  assert.equal(getBucketAccessState(undefined), "unknown");
  assert.equal(getBucketAccessState({ name: "unknown" }), "unknown");
  assert.equal(
    getBucketAccessState({
      name: "unknown",
      domains: {
        managed: { enabled: false, domain: "pub-example.r2.dev" },
      },
    }),
    "unknown"
  );
});

test("opening a bucket does not enable public access", () => {
  const filename = path.join(root, "renderer/pages/home.tsx");
  const source = fs.readFileSync(filename, "utf8");
  const sourceFile = ts.createSourceFile(
    filename,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  let openBucket;

  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(sourceFile) === "openBucket"
    ) {
      openBucket = node;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  assert.ok(openBucket, "openBucket must exist");
  assert.match(openBucket.getText(sourceFile), /router\.push/);
  assert.doesNotMatch(
    openBucket.getText(sourceFile),
    /cf-enable-managed-domain/
  );
});
