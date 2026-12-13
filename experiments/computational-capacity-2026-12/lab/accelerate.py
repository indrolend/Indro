import json,time
from pathlib import Path

MASK=(1<<64)-1

def step(x):
    x ^= (x<<13)&MASK
    x ^= x>>7
    x ^= (x<<17)&MASK
    return x&MASK

def apply(A,x):
    y=0
    while x:
        bit=x&-x
        y ^= A[bit.bit_length()-1]
        x ^= bit
    return y

def compose(A,B):
    return [apply(A,b) for b in B]

def advance(x,n):
    A=[step(1<<i) for i in range(64)]
    while n:
        if n&1:
            x=apply(A,x)
        n >>= 1
        if n:
            A=compose(A,A)
    return x

for seed in [0,1,42,MASK]:
    x=seed
    for n in range(256):
        assert advance(seed,n)==x
        x=step(x)

print("Small-state equivalence: 1024/1024 PASS")

rows=json.loads(Path("procedure-economy.json").read_text())
expected=int(rows[0]["output"])

t=time.perf_counter()
result=advance(1,50000000)
elapsed=time.perf_counter()-t

assert result==expected

print("50 million iterations: PASS")
print("Output:",result)
print("Matrix execution ms:",round(elapsed*1000,3))
print("Optimized native ms:",min(r["run"] for r in rows)*1000)
print("Speedup:",round(min(r["run"] for r in rows)/elapsed,2))

t=time.perf_counter()
result=advance(1,10**18)
print("10^18 iterations:",result)
print("Elapsed ms:",round((time.perf_counter()-t)*1000,3))

Path("matrix-acceleration.json").write_text(json.dumps({
    "dimension":64,
    "field":"GF(2)",
    "verified_iterations":50000000,
    "seconds":elapsed,
    "speedup":min(r["run"] for r in rows)/elapsed
},indent=2))
