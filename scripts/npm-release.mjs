import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, appendFileSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const name = "js-murmurhash3";
const repository = "tanguylegazon/js-murmurhash3";
const workflow = ".github/workflows/release.yaml";
const registry = "https://registry.npmjs.org/";
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const inventory = ["LICENSE", "README.md", "murmurhash3.d.ts", "murmurhash3.js", "package.json"];

function versionParts(version) {
    assert.equal(typeof version, "string");
    assert.match(version, stable, "Expected a stable package version");
    return version.split(".").map(BigInt);
}

function isNewer(version, previous) {
    const left = versionParts(version), right = versionParts(previous);
    for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) return left[i] > right[i];
    }
    return false;
}

export function releasePolicy(manifest, packument) {
    assert.equal(manifest.name, name);
    versionParts(manifest.version);
    assert.equal(packument.name, name);
    assert.ok(packument.versions && typeof packument.versions === "object" && !Array.isArray(packument.versions));
    const latest = packument["dist-tags"]?.latest;
    versionParts(latest);
    assert.equal(packument.versions[latest]?.name, name);
    assert.equal(packument.versions[latest]?.version, latest);
    const existing = packument.versions[manifest.version];
    if (existing) {
        assert.equal(existing.name, name);
        assert.equal(existing.version, manifest.version);
        return { version: manifest.version, latest, unpublished: false };
    }
    assert.ok(isNewer(manifest.version, latest), "Refusing to publish an older version as latest");
    for (const version of Object.keys(packument.versions)) {
        if (stable.test(version)) assert.ok(isNewer(manifest.version, version), "A newer stable version already exists");
    }
    return { version: manifest.version, latest, unpublished: true };
}

export async function readRegistry(request = fetch) {
    const response = await request(new URL(name, registry), {
        redirect: "error", headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(20000),
    });
    // This is an established package. Even a package-level 404 is not permission to publish.
    assert.equal(response.status, 200, "Could not read the established public npm package");
    return response.json();
}

const integrityOf = bytes => "sha512-" + createHash("sha512").update(bytes).digest("base64");

export function verifyPack(report, manifest, directory) {
    versionParts(manifest.version);
    assert.equal(manifest.name, name);
    assert.equal(report.length, 1);
    const [packed] = report;
    assert.equal(packed.name, name);
    assert.equal(packed.version, manifest.version);
    assert.equal(packed.filename, `${name}-${manifest.version}.tgz`);
    assert.equal(packed.filename, basename(packed.filename));
    assert.deepEqual(packed.files.map(({ path }) => path).sort(), inventory);
    const integrity = integrityOf(readFileSync(join(directory, packed.filename)));
    assert.equal(packed.integrity, integrity);
    return integrity;
}

export async function verifyPublished(version, integrity, { request = fetch, wait = delay, attempts = 61 } = {}) {
    versionParts(version);
    for (let i = 0; i < attempts; i++) {
        const packument = await readRegistry(request);
        assert.equal(packument.name, name);
        const metadata = packument.versions?.[version];
        if (metadata) {
            assert.equal(metadata.name, name);
            assert.equal(metadata.version, version);
            assert.equal(metadata.dist.integrity, integrity, "Published tarball integrity differs");
            const tarball = new URL(metadata.dist.tarball);
            assert.equal(tarball.href, new URL(`${name}/-/${name}-${version}.tgz`, registry).href);
            const response = await request(tarball, {
                redirect: "error", headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(20000),
            });
            if (response.status !== 404) {
                assert.equal(response.status, 200);
                assert.equal(integrityOf(Buffer.from(await response.arrayBuffer())), integrity);
                const latest = packument["dist-tags"]?.latest;
                if (latest !== version) assert.ok(isNewer(version, latest), "npm latest moved ahead");
                if (latest === version && metadata.dist.attestations?.provenance?.predicateType === "https://slsa.dev/provenance/v1") return;
            }
        }
        if (i + 1 < attempts) await wait(10000);
    }
    throw Error("npm publication is not fully visible; inspect the exact version before attempting another publication");
}

export function verifyAudit(report, lock, version, integrity, source) {
    versionParts(version);
    assert.match(source, /^[a-f0-9]{40}$/);
    assert.match(integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
    const path = `node_modules/${name}`;
    assert.deepEqual(Object.keys(lock.packages).sort(), ["", path]);
    assert.equal(lock.packages[path].version, version);
    assert.equal(lock.packages[path].integrity, integrity);
    assert.deepEqual(report.invalid, [], "Invalid npm signatures or attestations");
    assert.deepEqual(report.missing, [], "Missing npm signatures");
    const packages = (report.verified ?? []).filter(entry => entry.name === name && entry.version === version);
    assert.equal(packages.length, 1);
    assert.equal(new URL(packages[0].registry).origin, new URL(registry).origin);
    const provenance = packages[0].attestationBundles.filter(entry => entry.predicateType === "https://slsa.dev/provenance/v1");
    assert.equal(provenance.length, 1);
    const envelope = provenance[0].bundle.dsseEnvelope;
    assert.equal(envelope.payloadType, "application/vnd.in-toto+json");
    const statement = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
    assert.equal(statement._type, "https://in-toto.io/Statement/v1");
    assert.equal(statement.predicateType, "https://slsa.dev/provenance/v1");
    assert.deepEqual(statement.subject, [{ name: `pkg:npm/${name}@${version}`, digest: { sha512: Buffer.from(integrity.slice(7), "base64").toString("hex") } }]);
    const definition = statement.predicate.buildDefinition;
    assert.equal(definition.buildType, "https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1");
    assert.deepEqual(definition.externalParameters.workflow, {
        ref: "refs/heads/main", repository: `https://github.com/${repository}`, path: workflow,
    });
    assert.deepEqual(definition.resolvedDependencies, [{ uri: "git+https://github.com/tanguylegazon/js-murmurhash3@refs/heads/main", digest: { gitCommit: source } }]);
}

async function main() {
    const [mode, ...args] = process.argv.slice(2);
    if (mode === "plan") {
        const [operation, planFile] = args;
        assert.ok(["verify", "release"].includes(operation));
        const { planRelease } = await import("./github-release.mjs");
        const packument = await readRegistry();
        const plan = await planRelease(packument);
        if (plan.version) releasePolicy({ name, version: plan.version }, packument);
        writeFileSync(planFile, JSON.stringify(plan));
        appendFileSync(process.env.GITHUB_OUTPUT,
            `version=${plan.version ?? plan.previous}\nshould_publish=${operation === "release" && plan.version !== null}\n`);
        console.log(plan.version ? `Candidate version ${plan.version}` : "No release required by the commit history");
    } else if (mode === "stage" || mode === "pack") {
        const [directory, version, report] = args;
        versionParts(version);
        const { name: packageName, private: privatePackage, version: sourceVersion, ...metadata } =
            JSON.parse(readFileSync("package.json", "utf8"));
        assert.equal(packageName, name);
        assert.equal(privatePackage, true, "The source manifest must be private");
        assert.equal(sourceVersion, undefined, "The release plan supplies the public package version");
        delete metadata.devDependencies;
        const manifest = { name, version, ...metadata };
        if (mode === "stage") {
            mkdirSync(directory);
            for (const file of inventory) {
                if (file !== "package.json") copyFileSync(file, join(directory, file));
            }
            writeFileSync(join(directory, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
        } else {
            const integrity = verifyPack(JSON.parse(readFileSync(report, "utf8")), manifest, directory);
            appendFileSync(process.env.GITHUB_OUTPUT, `integrity=${integrity}\n`);
        }
    } else if (mode === "prepare-publish" || mode === "publish-github") {
        const [directory, version, integrity] = args;
        versionParts(version);
        const plan = JSON.parse(readFileSync(join(directory, "release-plan.json"), "utf8"));
        assert.equal(plan.version, version);
        assert.equal(process.env.GITHUB_WORKFLOW_REF, `${repository}/${workflow}@refs/heads/main`);
        assert.equal(process.env.GITHUB_WORKFLOW_SHA, plan.source);
        assert.ok(["push", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME));
        const tarball = join(directory, `${name}-${version}.tgz`);
        assert.equal(integrityOf(readFileSync(tarball)), integrity, "Validated tarball SHA512 differs");
        const { preparePublish, publishGitHub } = await import("./github-release.mjs");
        if (mode === "prepare-publish") {
            const publish = await preparePublish(plan, integrity, await readRegistry(), releasePolicy);
            if (publish) {
                const state = releasePolicy({ name, version }, await readRegistry());
                assert.ok(state.unpublished && state.latest === plan.previous, "Registry changed after recording publish intent");
            }
            appendFileSync(process.env.GITHUB_OUTPUT, `publish=${publish}\n`);
        } else {
            await publishGitHub(plan, integrity, tarball, directory);
        }
    } else if (mode === "verify") {
        await verifyPublished(args[0], args[1]);
    } else if (mode === "audit") {
        verifyAudit(JSON.parse(readFileSync(args[3], "utf8")), JSON.parse(readFileSync(args[4], "utf8")), args[0], args[1], args[2]);
        console.log("npm signature and exact source provenance verified.");
    } else throw Error("Unknown npm release command");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
