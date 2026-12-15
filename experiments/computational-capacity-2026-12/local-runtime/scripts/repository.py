"""Read-only Git operations for the operator-selected repository."""

import os
import re
import subprocess
from pathlib import Path


def _git(repo, *args, strip=True):
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
    env.update(GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0")
    output = subprocess.run(
        ["git", "--no-pager", "--no-optional-locks", "-c", "core.fsmonitor=false",
         "-c", "core.hooksPath=/dev/null", "-C", str(repo), *args],
        env=env, capture_output=True, check=True, timeout=15, encoding="utf-8", errors="replace",
    ).stdout
    return output.strip() if strip else output


def repository_state(repo):
    """Report branch, commit and tracked working-tree changes."""
    root = Path(_git(repo, "rev-parse", "--show-toplevel")).resolve()
    if root != repo:
        raise ValueError("Select the repository root explicitly")
    commit = _git(repo, "rev-parse", "--verify", "HEAD")
    branch = _git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    dirty = _git(repo, "status", "--porcelain=v1", "--untracked-files=no")
    return {"commit": commit, "branch": branch, "tracked_changed": len(dirty.splitlines())}


def _commit(repo, ref):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,127}", ref):
        raise ValueError("Expected a simple Git ref")
    return _git(repo, "rev-parse", "--verify", "--end-of-options", ref + "^{commit}")


def compare_repository(repo, base, head):
    """Return commit divergence between two refs, with base-only and head-only counts."""
    base_sha, head_sha = _commit(repo, base), _commit(repo, head)
    left, right = _git(repo, "rev-list", "--left-right", "--count", f"{base_sha}...{head_sha}").split()
    return {"base": base_sha, "head": head_sha, "base_only": int(left), "head_only": int(right)}


def changed_paths(repo, base, head):
    """Summarize committed changed paths by top-level directory between two refs."""
    from collections import Counter

    base_sha, head_sha = _commit(repo, base), _commit(repo, head)
    paths = _git(repo, "diff", "--no-ext-diff", "--no-textconv", "--no-renames",
                 "--name-only", "-z", base_sha, head_sha, "--", strip=False).split("\0")
    paths = [path for path in paths if path]
    counts = Counter(path.split("/", 1)[0] for path in paths)
    return {"base": base_sha, "head": head_sha, "path_count": len(paths),
            "top_level": dict(sorted(counts.items())[:30])}
