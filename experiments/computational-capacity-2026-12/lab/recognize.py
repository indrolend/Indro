import random,time,json
from pathlib import Path

MASK=(1<<64)-1
rng=random.Random(42)

def xor_shift(x):
    x^=(x<<13)&MASK
    x^=x>>7
    x^=(x<<17)&MASK
    return x&MASK

def rotate(x):
    return ((x<<7)|(x>>57))&MASK

def apply(A,x):
    y=0
    while x:
        bit=x&-x
        y^=A[bit.bit_length()-1]
        x^=bit
    return y

def discover(f,width=64,trials=1024):
    b=f(0)
    A=[f(1<<i)^b for i in range(width)]

    for i in range(trials):
        x=rng.getrandbits(width)
        expected=f(x)
        predicted=apply(A,x)^b

        if expected!=predicted:
            return {
                "class":"non-affine",
                "counterexample":x,
                "expected":expected,
                "predicted":predicted,
                "tests":i+1
            }

    return {
        "class":"affine-candidate" if b else "linear-candidate",
        "matrix":A,
        "offset":b,
        "tests":trials
    }

def advance(model,x,n):
    A=model["matrix"]+[model["offset"]|(1<<64)]
    x|=1<<64

    while n:
        if n&1:
            x=apply(A,x)
        n>>=1
        if n:
            A=[apply(A,v) for v in A]

    return x&MASK

functions={
    "xorshift":xor_shift,
    "rotate":rotate,
    "xor_constant":lambda x:x^123456789,
    "affine_shift":lambda x:xor_shift(x)^987654321,
    "addition":lambda x:(x+1)&MASK,
    "multiplication":lambda x:(x*3)&MASK,
    "quadratic":lambda x:(x*x)&MASK,
    "and_shift":lambda x:x&(x>>1)
}



def prepare(model, maximum):
    A = model["matrix"] + [model["offset"] | (1<<64)]
    powers = [A]
    for _ in range(1, maximum.bit_length()):
        A = [apply(A,v) for v in A]
        powers.append(A)
    return powers

def execute_prepared(powers,x,n):
    x |= 1<<64
    i = 0
    while n:
        if n&1:
            x = apply(powers[i],x)
        n >>= 1
        i += 1
    return x&MASK

if __name__ == "__main__":
    results={}

    for name,f in functions.items():
        t=time.perf_counter()
        model=discover(f)
        discovery=time.perf_counter()-t

        if model["class"]!="non-affine":
            for _ in range(32):
                seed=rng.getrandbits(64)
                n=rng.randrange(1,1000)
                expected=seed
                for i in range(n):
                    expected=f(expected)
                assert advance(model,seed,n)==expected

            model["iterationTests"]=32

            t=time.perf_counter()
            model["jump"]=advance(model,1,10**18)
            model["jumpMs"]=(time.perf_counter()-t)*1000

        model["discoveryMs"]=discovery*1000
        results[name]=model

        print(name,model["class"],
              "tests",model["tests"],
              "discovery_ms",round(discovery*1000,3),
              "jump_ms",round(model.get("jumpMs",0),3))

    Path("algebraic-capabilities.json").write_text(
        json.dumps(results,indent=2))

    print("Accepted:",sum(
        r["class"]!="non-affine" for r in results.values()))
    print("Rejected:",sum(
        r["class"]=="non-affine" for r in results.values()))
