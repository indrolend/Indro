import json
from collections import Counter
from itertools import combinations
from pathlib import Path
import numpy as np

d=json.loads(Path("trajectory.json").read_text())
trace=d["trace"]

tests={
    "gif_coherence":lambda s:
        (s["preparedToGifCanvas"] is None)==
        (s["preparedToGifKey"] is None),
    "idle_coherence":lambda s:
        s["isTransitioning"] or s["activeTarget"] is None
}

print("=== VIOLATION LIFETIMES ===")
for name,test in tests.items():
    episodes=[]
    start=None

    for i,r in enumerate(trace):
        valid=test(r["state"])

        if not valid and start is None:
            start=i

        if valid and start is not None:
            a,b=trace[start],r
            episodes.append({
                "from":a["line"],
                "to":b["line"],
                "ms":b["time"]-a["time"],
                "sameInput":a.get("input")==b.get("input")
            })
            start=None

    print(name)
    print(" recovered:",len(episodes))
    print(" unresolved:",int(start is not None))
    if episodes:
        print(" duration_ms:",
              np.percentile([e["ms"] for e in episodes],
                            [0,50,95,100]).round(4).tolist())
        print(" recovery_paths:",Counter(
            (e["from"],e["to"]) for e in episodes))
        print(" crossed_input:",sum(
            not e["sameInput"] for e in episodes))

print("\n=== OBSERVED FUNCTIONAL DEPENDENCIES ===")

keys=list(trace[0]["state"])
columns={
    k:[json.dumps(r["state"][k],sort_keys=True)
       for r in trace]
    for k in keys
}

varying=[k for k in keys if len(set(columns[k]))>1]

def determines(a,b):
    mapping={}
    for x,y in zip(columns[a],columns[b]):
        if x in mapping and mapping[x]!=y:
            return False
        mapping[x]=y
    return True

for a,b in combinations(varying,2):
    ab,ba=determines(a,b),determines(b,a)
    if ab and ba:
        print(a,"<=>",b)
    elif ab:
        print(a,"=>",b)
    elif ba:
        print(b,"=>",a)

print("\n=== RECURRING MUTATION MOTIFS ===")
lines=[r["line"] for r in trace]
motifs=[]
for n in range(3,13):
    counts=Counter(tuple(lines[i:i+n])
                   for i in range(len(lines)-n+1))
    for seq,count in counts.items():
        if count>=3:
            motifs.append(((n-1)*count,count,seq))

for gain,count,seq in sorted(motifs,reverse=True)[:8]:
    print("gross",gain,"count",count,"lines",seq)

print("\n=== UNEXERCISED STATE DIMENSIONS ===")
print([k for k in keys if k not in varying])
