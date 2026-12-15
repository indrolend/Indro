import random,time,json
from pathlib import Path

from recognize import MASK, rng, functions, discover, advance

def modular(f,trials=1024):
    b=f(0)
    a=(f(1)-b)&MASK

    for i in range(trials):
        x=rng.getrandbits(64)
        if f(x)!=((a*x+b)&MASK):
            return None

    return a,b

def jump_modular(model,x,n):
    a,b=model

    while n:
        if n&1:
            x=(a*x+b)&MASK
        a,b=(a*a)&MASK,(a*b+b)&MASK
        n>>=1

    return x


if __name__ == "__main__":
    results={}

    for name,f in functions.items():
        models=[]
        t=time.perf_counter()

        m=modular(f)
        if m is not None:
            models.append(("modular-affine",m,jump_modular))

        m=discover(f)
        if m["class"]!="non-affine":
            models.append(("binary-affine",m,advance))

        discovery_ms=(time.perf_counter()-t)*1000

        for kind,model,jump in models:
            for _ in range(32):
                x=rng.getrandbits(64)
                n=rng.randrange(1000)
                expected=x
                for i in range(n):
                    expected=f(expected)
                assert jump(model,x,n)==expected

        candidates=[]
        for kind,model,jump in models:
            t=time.perf_counter()
            output=jump(model,1,10**18)
            ms=(time.perf_counter()-t)*1000
            candidates.append({
                "representation":kind,
                "model":model,
                "jumpMs":ms,
                "output":output
            })

        assert len({c["output"] for c in candidates})<=1

        best=min(candidates,key=lambda c:c["jumpMs"]) if candidates else None

        results[name]={
            "discoveryMs":discovery_ms,
            "candidates":candidates,
            "selected":best
        }

        print(name,
              "models",len(candidates),
              "selected",best["representation"] if best else "unresolved",
              "jump_us",round(best["jumpMs"]*1000,2) if best else None)

    Path("multi-algebra.json").write_text(
        json.dumps(results,indent=2))

    print("Coverage:",sum(
        r["selected"] is not None for r in results.values()),
        "/",len(results))
