// The release this build of NEXUS is. package.json is managed by the site builder, so the product version lives here.
// Shown in the workspace's About panel and in README.md; the local Git tag of the same name marks the release commit.

export const NEXUS_VERSION = "1.0.0-beta";
export const NEXUS_RELEASE = "NEXUS v1.0.0-beta (local, not deployed)";
/** Project file format, circuit format and storage key versions this release reads and writes. */
export const NEXUS_FORMATS = { project: 3, circuit: 2 } as const;
