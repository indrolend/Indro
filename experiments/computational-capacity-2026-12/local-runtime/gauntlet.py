"""Verify compiled and replayed plans against independent read-only Git observations."""

from collections import Counter
import json
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

from agent import JOBS, ROOT, discover, plan


def git(repo, *args, strip=True):
    output = subprocess.check_output(["git", "--no-optional-locks", "-C", str(repo), *args],
                                     text=True, encoding="utf-8", errors="replace", timeout=15)
    return output.strip() if strip else output


def main(repo):
    prefix = uuid4().hex[:8]
    evidence = JOBS / f"{prefix}-gauntlet"
    evidence.mkdir(parents=True)
    head = git(repo, "rev-parse", "HEAD")
    baseline = git(repo, "rev-parse", "origin/main")
    branch = git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    left, right = map(int, git(repo, "rev-list", "--left-right", "--count",
                               f"{baseline}...{head}").split())
    paths = git(repo, "diff", "--no-renames", "--name-only", "-z", baseline, head, "--", strip=False)
    top_level = Counter(path.split("/", 1)[0] for path in paths.split("\0") if path)
    count = sum(top_level.values())
    cases = [
        ("a", "Report the repository's current branch and commit.", {"repository_state"}),
        ("b", "Count committed paths changed between origin/main and HEAD, grouped by root directory.",
         {"changed_paths"}),
        ("c", "Give a top-level directory breakdown of touched files between HEAD and origin/main.",
         {"changed_paths"}),
        ("d", "Report current branch and commit, commit divergence, and a changed-path directory "
         "breakdown. Compare origin/main to HEAD for both comparisons.",
         {"repository_state", "compare_repository", "changed_paths"}),
        ("e", "Repeat the verified composition.", {"repository_state", "compare_repository", "changed_paths"}),
    ]
    for invalid in ("import os", "repository_state(open('file'))", "repository_state.__call__()", "print('x')"):
        try:
            plan(invalid, discover())
        except ValueError:
            continue
        raise AssertionError(f"Rejected program was accepted: {invalid}")
    report = {}
    for case, intent, required in cases:
        request = evidence / f"{case}.md"
        request.write_text(intent, encoding="utf-8")
        job_id = f"{prefix}-{case}"
        argv = [sys.executable, str(ROOT / "agent.py"), "submit", job_id, str(request), "--repo", str(repo)]
        if case == "e":
            if not report["d"]["independent_verification"]:
                report[case] = {"independent_verification": False, "reason": "Composition failed verification"}
                break
            argv.extend(["--program", str(JOBS / f"{prefix}-d" / "run.py")])
        subprocess.run(argv, check=False, timeout=160)
        job = JOBS / job_id
        receipt = json.loads((job / "receipt.json").read_text(encoding="utf-8"))
        result = json.loads((job / "result.json").read_text(encoding="utf-8")) if receipt["task_success"] else []
        by_name = {row["script"]: row["value"] for row in result}
        verified = set(by_name) == required and len(result) == len(required)
        for name, value in by_name.items():
            if name == "repository_state":
                verified &= value["commit"] == head and value["branch"] == branch
            elif name == "compare_repository":
                verified &= (value["base"], value["head"], value["base_only"], value["head_only"]) == (
                    baseline, head, left, right)
            elif name == "changed_paths":
                verified &= {value["base"], value["head"]} == {baseline, head} and value["path_count"] == count
                verified &= value["top_level"] == dict(sorted(top_level.items())[:30])
        if case == "e":
            verified &= (result == previous and receipt["inference_calls"] == 0
                         and receipt["program_sha256"] == report["d"]["program_sha256"])
        previous = result
        report[case] = {**receipt, "independent_verification": bool(verified), "job": job_id}
    output = evidence / "comparison.json"
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(output)
    return 0 if all(item["independent_verification"] for item in report.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main(Path(sys.argv[1]).resolve(strict=True)))
