import assert from "node:assert/strict";
import test from "node:test";
import { inferVersion, remainingAssets } from "./github-release.mjs";

test("the official Conventional Commits rules infer SemVer from the release boundary", async () => {
    const infer = (...messages) => inferVersion(messages.map(message => ({ message })), "1.0.0");
    assert.equal(await infer(), null);
    assert.equal(await infer("ci: automate SemVer releases", "docs: clarify the API", "chore: update tooling"), null);
    assert.equal(await infer("perf: keep intermediate values in the int32 range"), "1.0.1");
    assert.equal(await infer("fix: handle overflow"), "1.0.1");
    assert.equal(await infer("feat: expose a new API", "perf: reduce allocations"), "1.1.0");
    assert.equal(await infer("feat!: change the API"), "2.0.0");
    assert.equal(await infer("fix: tighten the API\n\nBREAKING CHANGE: the first argument is now required"), "2.0.0");
});

test("release asset verification can resume uploads and rejects changed or duplicate assets", () => {
    const expected = new Map([["murmurhash3.js", "sha256:example"], ["LICENSE", "sha256:license"]]);
    const file = { name: "murmurhash3.js", state: "uploaded", digest: "sha256:example" };
    assert.deepEqual(remainingAssets({ assets: [file] }, expected), ["LICENSE"]);
    assert.throws(() => remainingAssets({ assets: [file, file] }, expected), /duplicate/);
    assert.throws(() => remainingAssets({ assets: [{ ...file, state: "starter" }] }, expected), /Incomplete/);
    assert.throws(() => remainingAssets({ assets: [{ ...file, digest: "sha256:other" }] }, expected), /differs/);
    assert.throws(() => remainingAssets({ assets: [{ ...file, name: "extra.tgz" }] }, expected), /Unexpected/);
});
