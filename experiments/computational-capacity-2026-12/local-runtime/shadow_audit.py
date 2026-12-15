"""Read-only lead for one Digital Breakdown optimization, not a C++ verifier."""

import hashlib
import json
from pathlib import Path
import re
import subprocess


def git(*args):
    return subprocess.check_output(["git", "--no-optional-locks", *args], text=True).strip()


def inspect():
    root = Path(git("rev-parse", "--show-toplevel"))
    source = root / "desktop/DesktopRenderer.cpp"
    data = source.read_bytes()
    lines = data.decode("utf-8").splitlines()
    start = next(i for i, s in enumerate(lines) if "void DesktopRenderer::drawHumanModel(" in s)
    end = next(i for i in range(start + 1, len(lines)) if lines[i].startswith("void DesktopRenderer::"))
    hits = [i+1 for i in range(start, end) if "triangle_geometry::faceNormal(" in lines[i]]
    calls = [i+1 for i, s in enumerate(lines) if re.search(r"drawHumanModel\([^;]*,true\)", s)]
    if len(hits) != 1 or len(calls) != 1:
        raise ValueError("Renderer shape changed; inspect manually")
    call = calls[0] - 1
    lighting = [i for i, s in enumerate(lines[:call])
                if "glDisable(GL_LIGHTING)" in s or "glEnable(GL_LIGHTING)" in s]
    if not lighting:
        raise ValueError("No preceding lighting statement")
    last = lighting[-1]
    pass_entries = []
    for index, line in enumerate(lines):
        if "drawShadowGeometry(state,plan,response,quality," not in line:
            continue
        start = next(i for i in range(index, -1, -1)
                     if re.match(r"(bool|void) DesktopRenderer::", lines[i]))
        pass_entries.append({"caller": lines[start].split("::", 1)[1].split("(", 1)[0],
                             "call_line": index+1,
                             "disables_lighting_before_call": any(
                                 "glDisable(GL_LIGHTING)" in s for s in lines[start:index])})
    return {"commit": git("rev-parse", "HEAD"), "source": source.relative_to(root).as_posix(),
            "working_file_sha256": hashlib.sha256(data).hexdigest(),
            "normal_line": hits[0], "shadow_call_line": calls[0], "lighting_statement_line": last+1,
            "textual_lighting_disabled": "glDisable(GL_LIGHTING)" in lines[last],
            "shadow_pass_entries": pass_entries,
            "normal_has_local_shadow_guard": "if(!shadow)" in lines[hits[0]-1],
            "scope": "source-level candidate only; no GPU timing or pixel equivalence proved"}


if __name__ == "__main__":
    print(json.dumps(inspect()))
