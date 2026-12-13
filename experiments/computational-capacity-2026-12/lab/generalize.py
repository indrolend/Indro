import random,json,time,urllib.request
from pathlib import Path
from collections import defaultdict
import numpy as np

# Reuse the existing algorithms and typed grammar,
# without executing the original benchmark.
source=Path("symbolic-typed.py").read_text()
exec(source[:source.index("\nrows=[]")])

rng=random.Random(42)
cases=[]

def add(op,prompt,args):
    cases.append({
        "operation":op,
        "prompt":prompt,
        "arguments":args,
        "expected":execute(op,args)
    })

for _ in range(20):
    a,b,c,d=[rng.randint(1,99) for _ in range(4)]
    add("arithmetic",f"Compute ({a}*{b}-{c})/{d}.",
        [a,b,c,d])

    a,b=rng.sample(range(-100,101),2)
    add("swap",f"Swap the values {a} and {b}.",[a,b])

    M=[[rng.randint(-5,5) for _ in range(rng.randint(2,4))]
       for _ in range(2)]
    M=[r[:min(map(len,M))] for r in M]
    add("gram",f"Multiply {M} by its transpose.",M)

    nodes=list("ABCDEFG"[:rng.randint(4,7)])
    edges=[[a,b] for a in nodes for b in nodes
           if a!=b and rng.random()<0.3]
    start=rng.choice(nodes)
    add("reachable",
        f"Find nodes reachable from {start}, including itself. "
        f"Directed edges: {json.dumps(edges)}.",
        [edges,start])

    s="".join(rng.choices("ABC",k=rng.randint(5,14)))
    words=sorted(set(
        "".join(rng.choices("ABC",k=rng.randint(2,4)))
        for _ in range(6)
    ))
    add("encode",
        f"Minimize tokens encoding {s} with dictionary "
        f"{json.dumps(words)} and literal characters.",
        [s,words])

    dx,dy,n=[rng.randint(1,30) for _ in range(3)]
    add("linear",
        f"Starting at zero, add {dx} to x and {dy} to y "
        f"{n} times. Return x,y,3*x-2*y.",
        [dx,dy,n])

rng.shuffle(cases)
Path("generalization-cases.json").write_text(json.dumps(cases))

def equivalent(case,result):
    expected=case["expected"]

    if case["operation"]=="encode":
        s,words=case["arguments"]
        return (
            isinstance(result,list)
            and all(isinstance(w,str) for w in result)
            and "".join(result)==s
            and len(result)==len(expected)
            and all(len(w)==1 or w in words for w in result)
        )

    return result==expected

start=time.perf_counter()
for c in cases:
    assert equivalent(c,execute(c["operation"],c["arguments"]))
print("DETERMINISTIC BASELINE",len(cases),
      round((time.perf_counter()-start)*1000,3),"ms")

rows=[]

for model in ["deepseek-coder:6.7b","llama3:latest"]:
    print("\nMODEL",model,flush=True)

    for i,c in enumerate(cases):
        start=time.monotonic()
        answer=None
        error=None
        correct=False
        tokens=0

        try:
            req=urllib.request.Request(
                "http://127.0.0.1:11434/api/generate",
                data=json.dumps({
                    "model":model,
                    "prompt":vocabulary+"\nTASK: "+c["prompt"],
                    "format":schema,
                    "stream":False,
                    "keep_alive":"5m",
                    "options":{
                        "temperature":0,
                        "num_ctx":2048,
                        "num_predict":256
                    }
                }).encode(),
                headers={"Content-Type":"application/json"}
            )

            with urllib.request.urlopen(req,timeout=90) as r:
                response=json.load(r)

            tokens=response.get("eval_count",0)
            answer=json.loads(response["response"])
            result=execute(answer["operation"],answer["arguments"])
            correct=equivalent(c,result)

        except Exception as e:
            error=str(e)

        rows.append({
            "model":model,
            "case":i,
            "operation":c["operation"],
            "correct":correct,
            "seconds":time.monotonic()-start,
            "tokens":tokens,
            "answer":answer,
            "error":error
        })

        Path("generalization-results.json").write_text(
            json.dumps(rows))

        if (i+1)%20==0:
            print(i+1,"/",len(cases),flush=True)

print("\n=== CAPABILITY FIELD ===")
groups=defaultdict(list)
for r in rows:
    groups[r["model"],r["operation"]].append(r)

for (m,op),rs in sorted(groups.items()):
    print(m,op,
          str(sum(r["correct"] for r in rs))+"/"+str(len(rs)),
          "median_ms",
          round(1000*np.median([r["seconds"] for r in rs])))

print("\n=== COMPLEMENTARITY ===")
C=np.array([
    [r["correct"] for r in rows if r["model"]==m]
    for m in ["deepseek-coder:6.7b","llama3:latest"]
],dtype=int)

print("Individual:",C.sum(axis=1).tolist())
print("Combined:",int(C.max(axis=0).sum()))
print("Unsolved:",int((C.max(axis=0)==0).sum()))
print("Disagreement:",round(float(np.mean(C[0]!=C[1])),3))
