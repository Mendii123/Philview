#!/usr/bin/env python3
"""Verify a testDebugUnitTest run from its JUnit XML, not from Gradle's summary.

This exists because of a failure mode this project has hit for real: `testDebugUnitTest`
prints **no test count when it is `UP-TO-DATE`**, which on a terminal (or a CI log) reads
exactly like a pass. That is how a stale "58 tests" claim survived here while the real
number was 85. `DEVELOPER_GUIDE.md` therefore makes "tally the JUnit XML" the rule, and this script
is that rule made executable so CI cannot regress to trusting the summary.

Checks, in order:
  1. The results directory exists and holds at least one XML file. The workflow deletes
     the directory *before* running Gradle, so an `UP-TO-DATE` no-op leaves nothing behind
     and fails here rather than passing silently.
  2. Zero failures and zero errors.
  3. Zero skipped. Skipping is not neutral: the web side of this project shipped a green
     CI for two months while its 8 most financially sensitive tests silently opted out
     (Q30). A skip must be a deliberate, visible decision, not something CI absorbs.

Prints a table and, when running under GitHub Actions, appends a summary to the job page.
Exit code 0 = pass, 1 = fail.

Run locally the same way CI does:
    python .github/scripts/check_test_results.py

On the stdlib XML parser: an automated check flags `xml.etree` for XXE/billion-laughs, and
that flag is worth answering rather than ignoring. It is declined deliberately here. The only
input is `app/build/test-results/`, written moments earlier by our own Gradle run on the same
runner, from a directory this script's own workflow deletes first -- there is no untrusted
document in the path. Adding a `defusedxml` pip install to every CI run to harden a parse of
our own build output would cost more than it protects. **If this script is ever pointed at XML
from anywhere else, revisit that.**
"""

from __future__ import annotations

import glob
import os
import sys
from xml.etree import ElementTree

RESULTS_GLOB = "app/build/test-results/testDebugUnitTest/*.xml"


def main() -> int:
    files = sorted(glob.glob(RESULTS_GLOB))

    if not files:
        print("FAIL: no JUnit XML found at %s" % RESULTS_GLOB)
        print()
        print("The results directory is deleted before the Gradle run, so an empty one means")
        print("the test task did not actually execute -- most likely it was UP-TO-DATE or")
        print("FROM-CACHE. That is a no-op wearing a pass's costume, which is exactly what")
        print("this check exists to catch. Re-run with --rerun-tasks to confirm.")
        return 1

    total = failures = errors = skipped = 0
    rows = []

    for path in files:
        root = ElementTree.parse(path).getroot()
        t = int(root.get("tests", 0))
        f = int(root.get("failures", 0))
        e = int(root.get("errors", 0))
        s = int(root.get("skipped", 0))
        total += t
        failures += f
        errors += e
        skipped += s
        rows.append((root.get("name", os.path.basename(path)), t, f, e, s))

    rows.sort(key=lambda r: r[0])

    width = max(len(r[0]) for r in rows)
    print("%-*s %6s %6s %6s %6s" % (width, "CLASS", "TESTS", "FAIL", "ERR", "SKIP"))
    for name, t, f, e, s in rows:
        print("%-*s %6d %6d %6d %6d" % (width, name, t, f, e, s))
    print("-" * (width + 28))
    print(
        "%-*s %6d %6d %6d %6d" % (width, "TOTAL (%d classes)" % len(files), total, failures, errors, skipped)
    )
    print()

    problems = []
    if total == 0:
        problems.append("0 tests were executed")
    if failures:
        problems.append("%d failing test(s)" % failures)
    if errors:
        problems.append("%d test error(s)" % errors)
    if skipped:
        problems.append(
            "%d skipped test(s) -- a skip must be a deliberate, visible decision, not "
            "something CI absorbs (see Q30)" % skipped
        )

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write("### Unit tests\n\n")
            fh.write("**%d tests across %d classes** " % (total, len(files)))
            fh.write("- %d failures, %d errors, %d skipped\n\n" % (failures, errors, skipped))
            if problems:
                fh.write("Failed because: %s\n" % "; ".join(problems))

    if problems:
        print("FAIL: %s" % "; ".join(problems))
        return 1

    print("PASS: %d tests across %d classes, 0 failures, 0 errors, 0 skipped." % (total, len(files)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
