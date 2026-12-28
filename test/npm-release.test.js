import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { releasePolicy, readRegistry, verifyPack, verifyPublished, verifyAudit } from "../scripts/npm-release.mjs";

const name = "js-murmurhash3";
const manifest = { name, version: "1.1.0" };
const published = { name, version: "1.0.0" };
const baseline = { name, "dist-tags": { latest: "1.0.0" }, versions: { "1.0.0": published } };

test("registry policy skips existing versions and permits only an absent newer stable version", () => {
    assert.deepEqual(releasePolicy(published, baseline), { version: "1.0.0", latest: "1.0.0", unpublished: false });
    assert.deepEqual(releasePolicy(manifest, baseline), { version: "1.1.0", latest: "1.0.0", unpublished: true });
    for (const version of ["0.9.9", "1.1.0-beta.0", "1.01.0", "1.0", "bad"]) assert.throws(() => releasePolicy({ name, version }, baseline));
    assert.throws(() => releasePolicy(manifest, { ...baseline, versions: { ...baseline.versions, "2.0.0": { name, version: "2.0.0" } } }), /newer stable/);
    assert.throws(() => releasePolicy({ ...manifest, name: "wrong" }, baseline));
    assert.throws(() => releasePolicy(manifest, { ...baseline, name: "wrong" }));
    assert.throws(() => releasePolicy(manifest, { ...baseline, versions: {} }));
});

test("established package registry reads fail closed for absent package, network and auth errors", async () => {
    for (const status of [404, 401, 403, 429, 500, 503]) {
        await assert.rejects(readRegistry(async () => new Response(null, { status })), /Could not read/);
    }
    await assert.rejects(readRegistry(async () => { throw Error("network unavailable"); }), /network unavailable/);
    assert.deepEqual(await readRegistry(async (url, options) => {
        assert.equal(url.href, "https://registry.npmjs.org/js-murmurhash3");
        assert.equal(options.redirect, "error");
        return Response.json(baseline);
    }), baseline);
});

test("pack identity, public inventory and exact SHA512 are required", () => {
    const dir = mkdtempSync(join(tmpdir(), "murmur-pack-test-"));
    try {
        const bytes = Buffer.from("package fixture"), filename = "js-murmurhash3-1.1.0.tgz";
        writeFileSync(join(dir, filename), bytes);
        const integrity = "sha512-" + createHash("sha512").update(bytes).digest("base64");
        const pack = { name, version: manifest.version, filename, integrity, files: ["LICENSE", "README.md", "murmurhash3.d.ts", "murmurhash3.js", "package.json"].map(path => ({ path })) };
        assert.equal(verifyPack([pack], manifest, dir), integrity);
        assert.throws(() => verifyPack([{ ...pack, filename: "../unexpected.tgz" }], manifest, dir));
        assert.throws(() => verifyPack([{ ...pack, files: [...pack.files, { path: "test.js" }] }], manifest, dir));
        assert.throws(() => verifyPack([{ ...pack, integrity: "sha512-wrong" }], manifest, dir));
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("post-publish readback waits for registry metadata, binary and provenance without mutation", async () => {
    const bytes = Buffer.from("exact package");
    const integrity = "sha512-" + createHash("sha512").update(bytes).digest("base64");
    const metadata = { ...manifest, dist: {
        integrity, tarball: `https://registry.npmjs.org/${name}/-/${name}-${manifest.version}.tgz`,
        attestations: { provenance: { predicateType: "https://slsa.dev/provenance/v1" } },
    } };
    const final = { ...baseline, "dist-tags": { latest: manifest.version }, versions: { ...baseline.versions, [manifest.version]: metadata } };
    let packageReads = 0, downloads = 0, waits = 0;
    await verifyPublished(manifest.version, integrity, {
        attempts: 3, wait: async () => waits++, request: async url => {
            if (url.pathname === `/${name}`) return Response.json(++packageReads === 1 ? baseline : final);
            assert.equal(url.href, metadata.dist.tarball);
            return ++downloads === 1 ? new Response(null, { status: 404 }) : new Response(bytes);
        },
    });
    assert.equal(packageReads, 3); assert.equal(downloads, 2); assert.equal(waits, 2);
    await assert.rejects(verifyPublished(manifest.version, integrity, { attempts: 2, wait: async () => {}, request: async () => Response.json(baseline) }), /not fully visible/);
    await assert.rejects(verifyPublished(manifest.version, integrity, { attempts: 1, request: async url => url.pathname === `/${name}` ? Response.json(final) : new Response("wrong bytes") }));
});


test("official audit requires exact signed registry package, source, workflow and tarball digest", () => {
    const bytes=Buffer.from("exact package");
    const integrity="sha512-"+createHash("sha512").update(bytes).digest("base64");
    const source="a".repeat(40), version=manifest.version;
    const lock={packages:{"":{},[`node_modules/${name}`]:{version,integrity}}};
    const statement={
        _type:"https://in-toto.io/Statement/v1",predicateType:"https://slsa.dev/provenance/v1",
        subject:[{name:`pkg:npm/${name}@${version}`,digest:{sha512:createHash("sha512").update(bytes).digest("hex")}}],
        predicate:{buildDefinition:{buildType:"https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1",
            externalParameters:{workflow:{ref:"refs/heads/main",repository:"https://github.com/tanguylegazon/js-murmurhash3",path:".github/workflows/distribute.yaml"}},
            resolvedDependencies:[{uri:"git+https://github.com/tanguylegazon/js-murmurhash3@refs/heads/main",digest:{gitCommit:source}}],
        }},
    };
    const result=()=>({invalid:[],missing:[],verified:[{name,version,registry:"https://registry.npmjs.org/",attestationBundles:[{
        predicateType:"https://slsa.dev/provenance/v1",bundle:{dsseEnvelope:{payloadType:"application/vnd.in-toto+json",payload:Buffer.from(JSON.stringify(statement)).toString("base64")}},
    }]}]});
    assert.doesNotThrow(()=>verifyAudit(result(),lock,version,integrity,source));
    assert.throws(()=>verifyAudit(result(),lock,version,integrity,"b".repeat(40)));
    assert.throws(()=>verifyAudit({...result(),missing:[{}]},lock,version,integrity,source));
    const absent=result();absent.verified[0].attestationBundles=[];
    assert.throws(()=>verifyAudit(absent,lock,version,integrity,source));
    statement.predicate.buildDefinition.externalParameters.workflow.path=".github/workflows/other.yaml";
    assert.throws(()=>verifyAudit(result(),lock,version,integrity,source));
});
