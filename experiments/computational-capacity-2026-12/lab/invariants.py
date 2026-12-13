import json
from collections import Counter
from pathlib import Path

d=json.loads(Path("trajectory.json").read_text())
trace=d["trace"]
assert trace, "No observations"

def abstract(s):
    return (
        s["currentSectionIdx"],
        s["currentItemIdx"],
        bool(s["isTransitioning"]),
        bool(s["isPulling"]),
        s["activeTarget"] is not None,
        s["queuedTarget"] is not None,
        s["isAsymptoteGameActive"]
    )

states=[abstract(r["state"]) for r in trace]
edges=Counter(
    (a,b) for a,b in zip(states,states[1:]) if a!=b
)

print("=== REACHABILITY ===")
print("Unique abstract states:",len(set(states)))
print("Unique observed transitions:",len(edges))
print("Lifecycle states:",dict(Counter(
    (s[2],s[3]) for s in states
)))

tests={
    "pull_requires_transition":
        lambda s:not s["isPulling"] or s["isTransitioning"],

    "gif_resource_coherence":
        lambda s:(s["preparedToGifCanvas"] is None)
                 ==(s["preparedToGifKey"] is None),

    "game_destination_coherence":
        lambda s:(s["gameModePullSecIdx"] is None)
                 ==(s["gameModePullItemIdx"] is None),

    "idle_has_no_active_target":
        lambda s:s["isTransitioning"]
                 or s["activeTarget"] is None,

    "preview_dimensions":
        lambda s:s["pullPreviewParticles"] is None
                 or (s["pullPreviewCanvasW"]>0
                     and s["pullPreviewCanvasH"]>0)
}

print("\n=== INVARIANT MINING ===")
for name,test in tests.items():
    failures=[r for r in trace if not test(r["state"])]
    print(name,"violations:",len(failures))
    if failures:
        r=failures[0]
        print(" first:",{
            "line":r["line"],
            "input":r.get("input"),
            "state":abstract(r["state"])
        })

print("\n=== FREQUENT TRANSITIONS ===")
for (a,b),n in edges.most_common(8):
    print(a,"->",b,"count:",n)

Path("state-graph.json").write_text(json.dumps({
    "sourceHash":d["sourceHash"],
    "states":sorted(set(states)),
    "edges":[{"from":a,"to":b,"count":n}
             for (a,b),n in edges.items()]
}))
