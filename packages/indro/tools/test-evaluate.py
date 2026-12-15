"""Regression tests for the restricted executable language."""
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from indro_lang import IndroError, compile_program, evaluate, parse, specialize

permit = {"read", "write", "exec"}
vocabulary = {"learned": {"steps": ["native-check"]},
              "native-check": {"steps": ["verify-native DataEngineCheckpointTest"]}}
source = """program checkpoint
intent 'verify checkpoint replay'
permit read write exec
flow main:
  do learned
  emit done
"""
plan = compile_program(parse(source), {}, vocabulary, permit)
rebuilt = compile_program(parse(specialize(plan)), {}, {}, permit)
calls = []

def runner(args, *, check):
    assert not check
    calls.append(args)
    return subprocess.CompletedProcess(args, 23)

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    for candidate in (plan, rebuilt):
        assert evaluate(candidate, permit, root, root, root, runner) == 23
    assert calls[0] == calls[1]
    assert calls[0][-2:] == ["--test-regex", "^DataEngineCheckpointTest$"]
    calls.clear()
    def succeed(args, *, check):
        calls.append(args)
        return subprocess.CompletedProcess(args, 0)
    assert evaluate(rebuilt, permit, root, root, root, succeed) == 0
    assert len(calls) == 1
    def rejected(candidate, allowed=permit):
        calls.clear()
        try:
            evaluate(candidate, allowed, root, root, root, succeed)
        except IndroError:
            assert not calls
        else:
            raise AssertionError("invalid plan executed")
    rejected(plan, {"write"})
    rejected({**plan, "inferredEffects": []}, {"write"})
    bad = compile_program(parse(source + "  ensure runtime success\n"), {}, vocabulary, permit)
    rejected(bad)
    parallel = compile_program(parse(source + "  parallel:\n    emit later\n"), {}, vocabulary, permit)
    rejected(parallel)
    wrong = compile_program(parse(source.replace("do learned", "do verify-native .*")), {}, {}, permit)
    rejected(wrong)
    footing = compile_program(parse(source.replace("do learned", "do verify-footing landing-late")), {}, {}, permit)
    rejected(footing, {"write"})
    rejected(footing)
    assert evaluate(footing, {"exec"}, None, None, None, succeed,
                    runtime=root / "replay.exe", runtime_sha256="a" * 64) == 0
    assert calls[0][2:5] == ["verify-footing", "--fixture", "landing-late"]
print("INDRO_TEST PASS evaluator authority, preflight, failure and detached source")
