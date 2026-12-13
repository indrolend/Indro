import re,json,time
from pathlib import Path
from collections import defaultdict,Counter

cases=json.loads(Path("generalization-cases.json").read_text())
groups=defaultdict(list)

for c in cases:
    groups[c["operation"]].append(c)

train=[]
test=[]

for group in groups.values():
    train.extend(group[:10])
    test.extend(group[10:])

def representations(value):
    if isinstance(value,str):
        return [(value,"str")]
    if isinstance(value,int):
        return [(str(value),"int")]
    if isinstance(value,list):
        return [(json.dumps(value),"json")]
    return []

def infer(case):
    text=case["prompt"]
    args=case["arguments"]

    # Discover whether the entire argument list is embedded.
    whole=json.dumps(args)
    if whole in text:
        i=text.index(whole)
        return (
            case["operation"],
            re.escape(text[:i])+r"(\[.*\])"+
            re.escape(text[i+len(whole):]),
            ("whole",),
            (0,)
        )

    spans=[]
    occupied=set()

    for index,value in enumerate(args):
        found=False

        for literal,kind in representations(value):
            for m in re.finditer(re.escape(literal),text):
                a,b=m.span()

                if kind=="int":
                    if a and text[a-1].isdigit():
                        continue
                    if b<len(text) and text[b].isdigit():
                        continue

                if any(i in occupied for i in range(a,b)):
                    continue

                spans.append((a,b,index,kind))
                occupied.update(range(a,b))
                found=True
                break

            if found:
                break

        if not found:
            return None

    spans.sort()
    parts=[]
    types=[]
    order=[]
    pos=0

    for a,b,index,kind in spans:
        parts.append(re.escape(text[pos:a]))
        parts.append({
            "int":r"(-?\d+)",
            "str":r"(\w+)",
            "json":r"(\[.*\])"
        }[kind])
        types.append(kind)
        order.append(index)
        pos=b

    parts.append(re.escape(text[pos:]))

    return (
        case["operation"],
        "".join(parts),
        tuple(types),
        tuple(order)
    )

def apply(rule,text):
    op,pattern,types,order=rule
    m=re.fullmatch(pattern,text)

    if not m:
        return None

    try:
        if types==("whole",):
            return op,json.loads(m[1])

        args=[None]*len(order)

        for value,kind,index in zip(m.groups(),types,order):
            args[index]={
                "int":int,
                "str":str,
                "json":json.loads
            }[kind](value)

        return op,args

    except (ValueError,TypeError):
        return None

start=time.perf_counter()

candidates=Counter(
    rule for c in train
    if (rule:=infer(c)) is not None
)

rules=[]

for rule,support in candidates.most_common():
    matches=[
        (c,apply(rule,c["prompt"]))
        for c in train
    ]
    matches=[(c,r) for c,r in matches if r is not None]

    if len(matches)<2:
        continue

    if all(r==(c["operation"],c["arguments"])
           for c,r in matches):
        rules.append(rule)

training_ms=(time.perf_counter()-start)*1000

def compile_intent(text):
    results=[r for rule in rules
             if (r:=apply(rule,text)) is not None]

    if results and all(r==results[0] for r in results):
        return results[0]

    return None

print("=== DISCOVERY ===")
print("Training examples:",len(train))
print("Candidate rules:",len(candidates))
print("Retained rules:",len(rules))
print("Discovery ms:",round(training_ms,3))

for op,pattern,types,order in rules:
    print(op,pattern,types,order)

print("\n=== HELD-OUT EVALUATION ===")

stats=defaultdict(Counter)
start=time.perf_counter()

for c in test:
    result=compile_intent(c["prompt"])
    status=(
        "correct" if result==(c["operation"],c["arguments"])
        else "miss" if result is None
        else "incorrect"
    )
    stats[c["operation"]][status]+=1

elapsed=time.perf_counter()-start

for op,s in sorted(stats.items()):
    print(op,dict(s))

total=Counter()
for s in stats.values():
    total.update(s)

print("TOTAL",dict(total))
print("Evaluation ms:",round(elapsed*1000,3))

Path("induced-grammar.json").write_text(json.dumps({
    "rules":rules,
    "training_examples":len(train),
    "discovery_ms":training_ms,
    "held_out":dict(total),
    "evaluation_ms":elapsed*1000
},indent=2))
