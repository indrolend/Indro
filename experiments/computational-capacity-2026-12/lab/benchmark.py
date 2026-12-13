import json
import time
import urllib.request
import statistics
import re
import ast
from pathlib import Path

BASE = "http://127.0.0.1:11434"

def api(path, data=None):
    req = urllib.request.Request(
        BASE + path,
        data=None if data is None else json.dumps(data).encode(),
        headers={"Content-Type":"application/json"}
    )
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.load(r)

models = [
    "qwen2.5-coder:1.5b-base",
    "deepseek-coder:6.7b",
    "llama3:latest",
    "gpt-oss:20b"
]

tasks = [
    ("arithmetic",
     "Compute (37*19-11)/4. Return only the number.",
     "173"),

    ("state",
     "x=2; y=5; x=x+y; y=x-y; x=x-y. "
     "Return the final [x,y] as JSON.",
     [5,2]),

    ("dependency",
     "A depends on B and C. B depends on D. "
     "C depends on E. D changes. Which nodes including D "
     "must be recomputed? Return a JSON array sorted alphabetically.",
     ["A","B","D"]),

    ("matrix",
     "Multiply [[1,0,1],[0,1,1]] by its transpose. "
     "Return only the resulting JSON matrix.",
     [[2,1],[1,2]]),

    ("reachability",
     "Transitions are A->B, B->C, C->B, C->D, E->A. "
     "Which nodes are reachable from B including B? "
     "Return a sorted JSON array.",
     ["B","C","D"]),

    ("compression",
     "Encode ABCDE using literal characters and dictionary "
     "words ABC, AB, CDE. Minimize token count. "
     "Return a JSON array of tokens.",
     ["AB","CDE"]),

    ("invariant",
     "Initially x=0,y=0. Each operation adds 2 to x "
     "and 3 to y. After 17 operations return [x,y,3*x-2*y] "
     "as JSON.",
     [34,51,0]),

    ("code",
     "Write one Python expression using variable xs that "
     "returns the sum of squares of its even integers. "
     "Return only the expression.",
     None)
]

def verify(name, answer, expected):
    answer = answer.strip()
    answer = re.sub(r"^```(?:python|json)?\s*","",answer)
    answer = re.sub(r"\s*```$","",answer).strip()

    if name == "code":
        try:
            tree = ast.parse(answer,mode="eval").body
            if not isinstance(tree,ast.Call):
                return False
            if not isinstance(tree.func,ast.Name):
                return False
            if tree.func.id != "sum" or len(tree.args)!=1:
                return False
            g = tree.args[0]
            if not isinstance(g,(ast.GeneratorExp,ast.ListComp)):
                return False
            if len(g.generators)!=1:
                return False
            c = g.generators[0]
            if not isinstance(c.target,ast.Name):
                return False
            v = c.target.id
            canonical = ast.dump(ast.parse(
                f"sum({v}**2 for {v} in xs if {v}%2==0)",
                mode="eval").body)
            return ast.dump(tree)==canonical
        except Exception:
            return False

    if isinstance(expected,str):
        try:
            return float(answer)==float(expected)
        except ValueError:
            return False

    try:
        return json.loads(answer)==expected
    except Exception:
        return False

results=[]

for model in models:
    print("\nMODEL",model,flush=True)
    try:
        for name,prompt,expected in tasks:
            start=time.monotonic()

            try:
                r=api("/api/generate",{
                    "model":model,
                    "prompt":prompt,
                    "stream":False,
                    "keep_alive":"5m",
                    "options":{
                        "temperature":0,
                        "seed":42,
                        "num_ctx":2048,
                        "num_predict":512
                    }
                })

                elapsed=time.monotonic()-start
                answer=r.get("response","")
                tokens=r.get("eval_count",0)
                duration=r.get("eval_duration",0)/1e9

                row={
                    "model":model,
                    "task":name,
                    "correct":verify(name,answer,expected),
                    "seconds":elapsed,
                    "tokens":tokens,
                    "tokens_per_second":tokens/max(duration,1e-9),
                    "load_seconds":r.get("load_duration",0)/1e9,
                    "prompt_tokens":r.get("prompt_eval_count",0),
                    "done_reason":r.get("done_reason"),
                    "answer":answer,
                    "thinking":r.get("thinking","")
                }

                results.append(row)
                print(name,
                      "PASS" if row["correct"] else "FAIL",
                      round(elapsed,2),"s",
                      round(row["tokens_per_second"],1),"tok/s",
                      flush=True)

            except Exception as e:
                results.append({
                    "model":model,"task":name,
                    "correct":False,"error":str(e),
                    "seconds":time.monotonic()-start
                })
                print("ERROR",name,str(e),flush=True)
                break

            finally:
                Path("model-benchmark.json").write_text(
                    json.dumps(results,indent=2))

        running=api("/api/ps")
        for m in running.get("models",[]):
            if m.get("name")==model:
                print("RESIDENT_GIB",
                      round(m.get("size",0)/2**30,2),
                      "GPU_GIB",
                      round(m.get("size_vram",0)/2**30,2),
                      flush=True)
    finally:
        try:
            api("/api/generate",{
                "model":model,"keep_alive":0
            })
        except Exception:
            pass

print("\n=== TOURNAMENT ===")
for model in models:
    rows=[r for r in results if r["model"]==model]
    passed=sum(r["correct"] for r in rows)
    seconds=sum(r["seconds"] for r in rows)
    speeds=[r["tokens_per_second"] for r in rows
            if "tokens_per_second" in r]

    print(model,
          f"score={passed}/{len(tasks)}",
          f"total={seconds:.2f}s",
          f"correct/min={60*passed/max(seconds,1e-9):.2f}",
          f"median_tok/s={statistics.median(speeds) if speeds else 0:.1f}")
