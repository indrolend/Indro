import json,time
from pathlib import Path
from collections import Counter,defaultdict

source=Path("induce.py").read_text()
exec(source[:source.index("start=time.perf_counter()")])

rows=json.loads(Path("generalization-results.json").read_text())
lookup=defaultdict(list)

for r in rows:
    lookup[r["case"]].append(r)

train_ids={
    i for i,c in enumerate(cases)
    if c in train
}

def observation(i,answer):
    return {
        "prompt":cases[i]["prompt"],
        "operation":answer["operation"],
        "arguments":answer["arguments"]
    }

def discover(examples):
    candidates=Counter()

    for c in examples:
        try:
            rule=infer(c)
            if rule:
                candidates[rule]+=1
        except (TypeError,ValueError,KeyError):
            pass

    retained=[]

    for rule,support in candidates.items():
        if support<2:
            continue

        matches=[
            (c,apply(rule,c["prompt"]))
            for c in examples
        ]
        matches=[(c,r) for c,r in matches if r is not None]

        if all(r==(c["operation"],c["arguments"])
               for c,r in matches):
            retained.append(rule)

    return retained,len(candidates)

report=[]

for mode in ["unfiltered","agreement","verified"]:
    examples=[]

    for i in sorted(train_ids):
        rs=[r for r in lookup[i]
            if isinstance(r["answer"],dict)
            and "operation" in r["answer"]
            and "arguments" in r["answer"]]

        if mode=="agreement":
            if len(rs)!=2 or rs[0]["answer"]!=rs[1]["answer"]:
                continue
            rs=rs[:1]

        if mode=="verified":
            rs=[r for r in rs if r["correct"]]

        examples.extend(observation(i,r["answer"]) for r in rs)

    start=time.perf_counter()
    rules,candidate_count=discover(examples)
    elapsed=(time.perf_counter()-start)*1000

    stats=Counter()
    by_op=defaultdict(Counter)

    for c in test:
        results=[r for rule in rules
                 if (r:=apply(rule,c["prompt"])) is not None]

        if not results:
            status="miss"
        elif any(r!=results[0] for r in results):
            status="conflict"
        elif results[0]==(c["operation"],c["arguments"]):
            status="correct"
        else:
            status="incorrect"

        stats[status]+=1
        by_op[c["operation"]][status]+=1

    print("\n===",mode.upper(),"===")
    print("Observations:",len(examples))
    print("Candidates:",candidate_count)
    print("Retained:",len(rules))
    print("Discovery ms:",round(elapsed,3))
    print("Held-out:",dict(stats))

    for op,s in sorted(by_op.items()):
        print(op,dict(s))

    report.append({
        "mode":mode,
        "observations":len(examples),
        "candidates":candidate_count,
        "rules":rules,
        "discovery_ms":elapsed,
        "held_out":dict(stats)
    })

Path("noisy-teacher.json").write_text(json.dumps(report,indent=2))
