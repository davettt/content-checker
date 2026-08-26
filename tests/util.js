/**
 * Minimal assertion harness — no test framework dependency, matching the
 * portfolio convention (see reqlab-rest/tests/util.js).
 *
 * This project has no server, so there is no harness.js: the smoke and
 * integration tiers do not apply (build-policy project-standards.md
 * "Testing tiers" — both are scoped to "any project with a server"). The unit
 * tier is the applicable one, covering the deterministic scoring logic and the
 * URL guard.
 */

const results = { passed: 0, failed: [] };

export async function test(name, fn) {
  try {
    await fn();
    results.passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.failed.push({ name, err });
    console.error(`  ✗ ${name}\n      ${err.message}`);
  }
}

export function assert(condition, message) {
  if (!condition) throw new Error(message ?? 'assertion failed');
}

export function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(
      `${message ?? 'not equal'}: expected ${expected}, got ${actual}`,
    );
  }
}

export function summarise(label) {
  const { passed, failed } = results;
  if (failed.length) {
    console.error(`\n${label}: ${passed} passed, ${failed.length} FAILED`);
    process.exit(1);
  }
  console.log(`\n${label}: ${passed} passed`);
  process.exit(0);
}
