"""File-based read-only capability compiler backed by local Ollama."""

import argparse
import ast
import hashlib
import inspect
import json
import re
import sys
import time
from pathlib import Path
from urllib.request import ProxyHandler, Request, build_opener

from scripts import repository

ROOT = Path(__file__).resolve().parent
JOBS = ROOT / "jobs"


def discover():
    return {
        name: fn for name, fn in inspect.getmembers(repository, inspect.isfunction)
        if not name.startswith("_") and fn.__module__ == repository.__name__
    }


def plan(program, functions):
    if not 0 < len(program) <= 4000:
        raise ValueError("Expected a bounded program")
    lines = ast.parse(program).body
    if not 1 <= len(lines) <= 5:
        raise ValueError("Expected one to five calls")
    calls = []
    for line in lines:
        call = line.value if isinstance(line, ast.Expr) else None
        if (not isinstance(call, ast.Call) or not isinstance(call.func, ast.Name)
                or call.func.id not in functions or call.keywords
                or any(not isinstance(arg, ast.Constant) or not isinstance(arg.value, str)
                       for arg in call.args)):
            raise ValueError("Only calls to reviewed functions with string arguments are allowed")
        args = [arg.value for arg in call.args]
        inspect.signature(functions[call.func.id]).bind(None, *args)
        calls.append((call.func.id, args))
    return calls


def compile_request(request, functions, model, receipt):
    catalog = "\n".join(
        f"{name}({', '.join(list(inspect.signature(fn).parameters)[1:])}): {fn.__doc__}"
        for name, fn in functions.items()
    )
    payload = {
        "model": model, "stream": False, "options": {"temperature": 0, "num_ctx": 2048, "num_predict": 192},
        "messages": [
            {"role": "system", "content": (ROOT / "instructions.md").read_text(encoding="utf-8") + "\n" + catalog},
            {"role": "user", "content": request},
        ],
    }
    client = build_opener(ProxyHandler({}))
    receipt.update(inference_calls=1, input_tokens=None, output_tokens=None)
    with client.open(Request("http://127.0.0.1:11434/api/chat", json.dumps(payload).encode(),
                             {"Content-Type": "application/json"}), timeout=120) as response:
        result = json.load(response)
    receipt.update(input_tokens=result.get("prompt_eval_count"), output_tokens=result.get("eval_count"))
    program = result["message"]["content"].strip()
    fenced = re.fullmatch(r"```(?:python)?\n(.*?)\n```", program, re.S)
    return fenced[1] if fenced else program


def write_json(path, value):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def submit(args, job):
    request = args.request.read_text(encoding="utf-8-sig")
    if not 0 < len(request) <= 3500:
        raise ValueError("Expected a request of 1 to 3500 characters")
    job.mkdir(parents=True)
    (job / "request.md").write_text(request, encoding="utf-8")
    start = time.monotonic()
    functions = discover()
    receipt = dict(task_success=False, verification_result="failed", inference_calls=0,
                   input_tokens=0, output_tokens=0, scripts_discovered=sorted(functions),
                   scripts_reused=[], scripts_created=[], model=args.model if not args.program else None,
                   human_interventions=None, repository=str(args.repo.resolve()))
    try:
        repo = args.repo.resolve(strict=True)
        state = repository.repository_state(repo)
        receipt.update(commit=state["commit"], branch=state["branch"])
        program = (args.program.read_text(encoding="utf-8") if args.program
                   else compile_request(request, functions, args.model, receipt))
        calls = plan(program, functions)
        (job / "run.py").write_text(program.rstrip() + "\n", encoding="utf-8", newline="\n")
        receipt["program_sha256"] = hashlib.sha256((job / "run.py").read_bytes()).hexdigest()
        receipt["capability_sha256"] = hashlib.sha256(Path(repository.__file__).read_bytes()).hexdigest()
        result = []
        for name, arguments in calls:
            value = functions[name](repo, *arguments)
            if not isinstance(value, dict):
                raise ValueError("Expected structured capability evidence")
            result.append({"script": name, "args": arguments, "value": value})
            receipt["scripts_reused"].append(name)
        if repository.repository_state(repo) != state:
            raise ValueError("Repository identity or tracked change count changed during execution")
        write_json(job / "result.json", result)
        receipt.update(task_success=True, verification_result="operation_completed")
    except Exception as error:
        receipt["error"] = f"{type(error).__name__}: {str(error)[:350]}"
    finally:
        receipt["wall_clock_ms"] = round((time.monotonic() - start) * 1000)
        write_json(job / "receipt.json", receipt)
    print(json.dumps(receipt))
    return 0 if receipt["task_success"] else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="operation", required=True)
    run = sub.add_parser("submit")
    run.add_argument("id")
    run.add_argument("request", type=Path)
    run.add_argument("--repo", type=Path, required=True)
    run.add_argument("--model", default="qwen2.5:7b")
    run.add_argument("--program", type=Path)
    show = sub.add_parser("result")
    show.add_argument("id")
    sequence = sub.add_parser("sequence", help="Fit a candidate using observations only")
    sequence.add_argument("observations", type=Path)
    sequence.add_argument("--index", type=int, default=4096)
    sequence.add_argument("--adaptive", action="store_true", help="Query an indexed observation file")
    args = parser.parse_args()
    if args.operation == "sequence":
        return sequence_candidate(args, parser)
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}", args.id):
        parser.error("Invalid job ID")
    job = JOBS / args.id
    if args.operation == "submit":
        return submit(args, job)
    receipt = json.loads((job / "receipt.json").read_text(encoding="utf-8"))
    result = json.loads((job / "result.json").read_text(encoding="utf-8")) if receipt["task_success"] else None
    print(json.dumps({"receipt": receipt, "result": result}, indent=2))
    return 0 if receipt["task_success"] else 1


def sequence_candidate(args, parser):
    with args.observations.open("rb") as handle:
        raw = handle.read(16385)
    if len(raw) > 16384:
        parser.error("Observation file exceeds 16 KiB")
    values = json.loads(raw)
    size_ok = isinstance(values, list) and (len(values) == 192 if args.adaptive else 24 <= len(values) <= 128)
    if (not size_ok
            or any(type(x) is not int or x.bit_length() > 64 for x in values)
            or not len(values) <= args.index <= 100000):
        parser.error("Expected 24 to 128 bounded integers (192 for --adaptive) and an unseen index up to 100000")
    sys.path.insert(0, str(ROOT.parent / "lab"))
    from blind_sequences import discover, predict

    if args.adaptive:
        from adaptive_sequences import acquire

        method, model, prefix, observed, trace, counters, costs = acquire(values.__getitem__, "B")
        values = prefix
        extra = {"observed_indexes": sorted(observed), "counters": counters, "costs": costs}
    else:
        method, model, trace = discover(values)
        extra = {}
    prediction = None
    if method:
        try:
            prediction = predict(method, model, values, args.index)
        except KeyError:
            pass
    print(json.dumps({"method": method, "representation": repr(model) if method else None,
                      "index": args.index, "prediction": prediction, "hypotheses": trace,
                      "verification": ("oracle_probes_only" if args.adaptive else "prefix_only")
                      if method else "no_candidate", **extra}))
    return 0 if prediction is not None else 1


if __name__ == "__main__":
    raise SystemExit(main())
