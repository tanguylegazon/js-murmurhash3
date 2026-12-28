import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeCommits } from "@semantic-release/commit-analyzer";
import { generateNotes } from "@semantic-release/release-notes-generator";
import semver from "semver";

const repository = "tanguylegazon/js-murmurhash3";
const api = `https://api.github.com/repos/${repository}`;
const repositoryUrl = `https://github.com/${repository}.git`;
const conventional = { preset: "conventionalcommits" };
const logger = { log() {} };
const sha = /^[a-f0-9]{40}$/;
const assets = ["LICENSE", "murmurhash3.d.ts", "murmurhash3.js"];

// npm 1.0.0 predates this workflow. The first packaging commit matches its
// package files (LICENSE line endings aside). npm's gitHead predates that commit.
export const bootstrap = {
    version: "1.0.0",
    source: "463d16b733dd6358abee177bec770220d518443e",
    gitHead: "256da49fa41a6e49175ecea7ca5a984c8a7dc66b",
    integrity: "sha512-p857oqa+1p0X3z9q8oQcNUJjpCHoFwh+gSwIjo/aB7LrC9A4sARaeobtZnBuRg3PwwMQh//Ss69tgCyIa+1OsQ==",
};

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

export async function inferVersion(commits, previous) {
    const type = await analyzeCommits(conventional, { commits, cwd: process.cwd(), logger });
    return type ? semver.inc(previous, type) : null;
}

async function github(path, { method = "GET", body, missing = false } = {}) {
    const token = process.env.GH_TOKEN;
    const response = await fetch(api + path, {
        method, redirect: "error", signal: AbortSignal.timeout(20000),
        headers: {
            accept: "application/vnd.github+json",
            "x-github-api-version": "2022-11-28",
            ...(token && { authorization: `Bearer ${token}` }),
            ...(body && { "content-type": "application/json" }),
        },
        body: body && JSON.stringify(body),
    });
    if (missing && response.status === 404) return null;
    assert.ok(response.ok, `GitHub ${method} ${path} returned ${response.status}`);
    return response.json();
}

function versionOf(release) {
    assert.equal(release.draft, false);
    assert.equal(release.prerelease, false);
    assert.equal(release.immutable, true, "GitHub release is not immutable");
    const version = release.tag_name.slice(1);
    assert.equal(semver.valid(version), version);
    assert.equal(semver.prerelease(version), null);
    assert.equal(release.tag_name, `v${version}`);
    return version;
}

export async function planRelease(packument) {
    const source = git("rev-parse", "HEAD");
    const latest = await github("/releases/latest", { missing: true });
    const previous = latest ? versionOf(latest) : bootstrap.version;
    const metadata = packument.versions?.[previous];
    assert.equal(metadata?.name, "js-murmurhash3");
    assert.equal(metadata.version, previous);
    const previousSource = latest ? git("rev-parse", `refs/tags/${latest.tag_name}^{commit}`) : bootstrap.source;
    if (latest) {
        assert.equal(latest.target_commitish, previousSource, "Previous GitHub tag and release source differ");
    } else {
        assert.equal(metadata.gitHead, bootstrap.gitHead, "Unexpected historical npm source");
        assert.equal(metadata.dist.integrity, bootstrap.integrity, "Unexpected historical npm tarball");
    }
    git("merge-base", "--is-ancestor", previousSource, source);
    const revisions = git("rev-list", `${previousSource}..${source}`);
    const commits = revisions ? revisions.split("\n").map(hash => ({ hash, message: git("show", "-s", "--format=%B", hash) })) : [];
    const version = await inferVersion(commits, previous);
    const registryLatest = packument["dist-tags"]?.latest;
    assert.ok(registryLatest === previous || (version && registryLatest === version),
        "npm and GitHub release history differ; rerun the original release before moving forward");
    if (!version) return { previous, version: null };
    const notes = await generateNotes(conventional, {
        commits, cwd: process.cwd(), logger, options: { repositoryUrl },
        lastRelease: { version: previous, gitTag: latest?.tag_name ?? bootstrap.source, gitHead: previousSource },
        nextRelease: { version, gitTag: `v${version}`, gitHead: source },
    });
    return { previous, version, source, notes };
}

async function drafts() {
    const pages = execFileSync("gh", [
        "api", "--paginate", `repos/${repository}/releases?per_page=100`,
        "--jq", '[.[] | select(.draft)] | @json',
    ], { encoding: "utf8" }).trim();
    return pages ? pages.split("\n").flatMap(page => JSON.parse(page)) : [];
}

const intent = ({ version, source }, integrity) =>
    `<!-- npm-publish-intent: js-murmurhash3@${version} ${source} ${integrity} -->`;

function assertDraft(release, plan, integrity) {
    assert.equal(release.draft, true);
    assert.equal(release.prerelease, false);
    assert.equal(release.tag_name, `v${plan.version}`);
    assert.equal(release.target_commitish, plan.source);
    assert.ok(release.body.endsWith(intent(plan, integrity)), "Draft has a different npm publish intent");
}

export async function preparePublish(plan, integrity, packument, releasePolicy) {
    assert.equal(process.env.RELEASE_ENABLED, "true", "Release disabled. Confirm GitHub release immutability and npm trusted publishing, then set the RELEASE_ENABLED repository variable to true.");
    assert.match(plan.source, sha);
    assert.equal(git("rev-parse", "HEAD"), plan.source);
    assert.equal(process.env.GITHUB_SHA, plan.source);
    const { latest, unpublished } = releasePolicy({ name: "js-murmurhash3", version: plan.version }, packument);
    assert.equal(await github(`/git/ref/tags/v${plan.version}`, { missing: true }), null, "Candidate tag already exists");
    const pending = await drafts();
    assert.ok(pending.length <= 1, "Multiple pending GitHub drafts");
    if (pending.length) {
        assertDraft(pending[0], plan, integrity);
        console.log("Existing publish intent. Continue with read-only npm verification.");
        return false;
    }
    assert.ok(unpublished && latest === plan.previous, "Registry changed since release planning");
    assert.equal((await github("/git/ref/heads/main")).object.sha, plan.source, "Main advanced since planning");
    const draft = await github("/releases", { method: "POST", body: {
        tag_name: `v${plan.version}`, target_commitish: plan.source, name: `v${plan.version}`,
        draft: true, prerelease: false, body: `${plan.notes.trimEnd()}\n\n${intent(plan, integrity)}`,
    } });
    assertDraft(draft, plan, integrity);
    const confirmed = await github(`/releases/${draft.id}`);
    assertDraft(confirmed, plan, integrity);
    return true;
}

export function remainingAssets(release, expected) {
    const remaining = new Set(expected.keys());
    for (const asset of release.assets) {
        assert.ok(remaining.delete(asset.name), `Unexpected or duplicate GitHub asset ${asset.name}`);
        assert.equal(asset.state, "uploaded", `Incomplete GitHub asset ${asset.name}`);
        assert.equal(asset.digest, expected.get(asset.name), `GitHub asset differs: ${asset.name}`);
    }
    return [...remaining];
}

export async function publishGitHub(plan, integrity, tarball, directory) {
    assert.equal(process.env.RELEASE_ENABLED, "true");
    assert.equal(process.env.GITHUB_SHA, plan.source);
    const tag = `v${plan.version}`;
    const expected = new Map(assets.map(file => {
        const bytes = execFileSync("tar", ["-xOzf", tarball, `package/${file}`]);
        writeFileSync(join(directory, file), bytes, { flag: "wx" });
        return [file, "sha256:" + createHash("sha256").update(bytes).digest("hex")];
    }));
    async function verifyRelease(release) {
        assert.equal(versionOf(release), plan.version);
        assert.equal(release.target_commitish, plan.source);
        assert.deepEqual(remainingAssets(release, expected), []);
        assert.equal((await github(`/git/ref/tags/${tag}`)).object.sha, plan.source);
    }
    const published = await github(`/releases/tags/${tag}`, { missing: true });
    if (published) {
        await verifyRelease(published);
        return;
    }
    const pending = await drafts();
    assert.equal(pending.length, 1, "Expected one pending GitHub draft");
    let [draft] = pending;
    assertDraft(draft, plan, integrity);
    const missing = remainingAssets(draft, expected);
    if (missing.length) {
        execFileSync("gh", ["release", "upload", tag, ...missing.map(file => join(directory, file)), "--repo", repository], { stdio: "inherit" });
        draft = await github(`/releases/${draft.id}`);
        assertDraft(draft, plan, integrity);
        assert.deepEqual(remainingAssets(draft, expected), []);
    }
    assert.equal(await github(`/git/ref/tags/${tag}`, { missing: true }), null, "Candidate tag already exists");
    const release = await github(`/releases/${draft.id}`, { method: "PATCH", body: {
        draft: false, make_latest: "true", body: draft.body.slice(0, -intent(plan, integrity).length).trimEnd(),
    } });
    await verifyRelease(release);
}
