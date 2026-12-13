import re,json,time,ast
from pathlib import Path

source=Path("symbolic-typed.py").read_text()
exec(source[:source.index("\nrows=[]")])

def compile_intent(text):
    patterns=[
        ("arithmetic",r"Compute \((-?\d+)\*(-?\d+)-(-?\d+)\)/(-?\d+)\.",
         lambda m:list(map(int,m.groups()))),

        ("swap",r"Swap the values (-?\d+) and (-?\d+)\.",
         lambda m:list(map(int,m.groups()))),

        ("gram",r"Multiply (\[.*\]) by its transpose\.",
         lambda m:ast.literal_eval(m[1])),

        ("reachable",r"Find nodes reachable from (\w+), including itself\. Directed edges: (\[.*\])\.",
         lambda m:[json.loads(m[2]),m[1]]),

        ("encode",r"Minimize tokens encoding (\w+) with dictionary (\[.*\]) and literal characters\.",
         lambda m:[m[1],json.loads(m[2])]),

        ("linear",r"Starting at zero, add (-?\d+) to x and (-?\d+) to y (\d+) times\. Return x,y,3\*x-2\*y\.",
         lambda m:list(map(int,m.groups())))
    ]

    for op,pattern,extract in patterns:
        m=re.fullmatch(pattern,text)
        if m:
            return op,extract(m)

    return None

cases=json.loads(Path("generalization-cases.json").read_text())
rows=json.loads(Path("generalization-results.json").read_text())

start=time.perf_counter()
correct=0
failures=[]

for c in cases:
    compiled=compile_intent(c["prompt"])
    if compiled is None:
        failures.append(c["prompt"])
        continue

    op,args=compiled
    ok=(op==c["operation"] and args==c["arguments"])
    ok=ok and execute(op,args)==c["expected"]
    correct+=ok

    if not ok:
        failures.append(c["prompt"])

elapsed=time.perf_counter()-start

print("=== DETERMINISTIC COMPILER ===")
print("Correct:",correct,"/",len(cases))
print("Total ms:",round(elapsed*1000,3))
print("Mean us:",round(elapsed*1e6/len(cases),3))
print("Failures:",failures[:3])

print("\n=== ROUTING POLICY ===")
lookup={(r["model"],r["case"]):r for r in rows}
policy={
    "arithmetic":"llama3:latest",
    "swap":"llama3:latest",
    "gram":"deepseek-coder:6.7b",
    "reachable":"deepseek-coder:6.7b",
    "encode":"deepseek-coder:6.7b",
    "linear":"llama3:latest"
}

selected=[
    lookup[policy[c["operation"]],i]
    for i,c in enumerate(cases)
]

print("Routed correct:",sum(r["correct"] for r in selected))
print("Routed seconds:",round(sum(r["seconds"] for r in selected),3))
print("All-model seconds:",round(sum(r["seconds"] for r in rows),3))

print("\n=== UNSOLVED BY EITHER MODEL ===")
for i,c in enumerate(cases):
    rs=[r for r in rows if r["case"]==i]
    if not any(r["correct"] for r in rs):
        print(c["prompt"])
        for r in rs:
            print(r["model"],r["answer"],r["error"])

Path("compiler-benchmark.json").write_text(json.dumps({
    "correct":correct,
    "total":len(cases),
    "seconds":elapsed,
    "policy":policy,
    "routed_correct":sum(r["correct"] for r in selected),
    "routed_seconds":sum(r["seconds"] for r in selected)
},indent=2))
