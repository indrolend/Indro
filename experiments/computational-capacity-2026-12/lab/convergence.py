import random,time,json
from pathlib import Path

from recognize import MASK, rng, functions, discover, advance

def jump(f,x,n,budget=4096):
    seen={}
    i=0
    while i<n:
        if x in seen:
            period=i-seen[x]
            remaining=(n-i)%period
            for _ in range(remaining):
                x=f(x)
            return x,i+remaining,period

        if i>=budget:
            return None,i,None

        seen[x]=i
        x=f(x)
        i+=1

    return x,i,None


if __name__ == "__main__":
    results={}

    for name,f in functions.items():
        tests=0
        resolved=0
        costs=[]
        periods=set()

        for _ in range(128):
            seed=rng.getrandbits(64)
            n=rng.randrange(256)
            expected=seed
            for i in range(n):
                expected=f(expected)

            actual,steps,period=jump(f,seed,n)
            assert actual==expected
            tests+=1

            actual,steps,period=jump(f,seed,10**18)
            if actual is not None:
                resolved+=1
                costs.append(steps)
                periods.add(period)

        results[name]={
            "equivalenceTests":tests,
            "resolved":resolved,
            "trials":128,
            "maxSteps":max(costs,default=None),
            "periods":sorted(periods)
        }

        print(name,results[name])

    Path("convergence-capabilities.json").write_text(
        json.dumps(results,indent=2))
