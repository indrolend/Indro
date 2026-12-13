import json
from pathlib import Path
from collections import defaultdict

rows=json.loads(Path("execution-corpus.json").read_text())
producers={}
edges=[]
groups=defaultdict(list)

for r in rows:
    argv=r.get("argv") or []
    if not argv:
        continue

    key=(r["project"],argv[0])

    if key in producers:
        p=producers[key]
        edges.append({
            "producer":p["id"],
            "consumer":r["id"],
            "artifact":argv[0],
            "producerArgv":p["argv"],
            "consumerArgv":argv,
            "durationMs":p["duration"]+r["duration"],
            "status":r["status"]
        })

    if r["status"]=="pass" and "-o" in argv:
        i=argv.index("-o")
        if i+1<len(argv):
            producers[r["project"],argv[i+1]]=r

for e in edges:
    p=e["producerArgv"]
    c=e["consumerArgv"]
    artifact=e["artifact"]

    signature=(
        Path(p[0]).name,
        tuple("$artifact" if a==artifact else a
              for a in p if a.startswith("-")),
        "$artifact",
        len(c)-1
    )

    groups[signature].append(e)

print("=== PRODUCER-CONSUMER EDGES ===")
for e in edges:
    print(e["producer"],"->",e["consumer"],
          Path(e["artifact"]).name,
          str(e["durationMs"])+"ms",e["status"])

print("\n=== STRUCTURAL FAMILIES ===")
for signature,es in groups.items():
    print(signature,"support",len(es))

print("\n=== DISCOVERY ===")
print("Edges:",len(edges))
print("Families:",len(groups))
print("Total paired execution ms:",
      sum(e["durationMs"] for e in edges))

Path("execution-dependencies.json").write_text(
    json.dumps(edges,indent=2))
