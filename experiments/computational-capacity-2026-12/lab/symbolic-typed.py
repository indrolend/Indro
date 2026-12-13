import json,time,urllib.request
from pathlib import Path
from collections import deque
import numpy as np

def execute(op,a):
    if op=="arithmetic":
        x,y,z,w=a
        return (x*y-z)/w

    if op=="swap":
        return a[::-1]

    if op=="gram":
        M=np.array(a)
        return (M@M.T).tolist()

    if op=="reachable":
        edges,start=a
        seen={start}
        q=deque([start])
        while q:
            u=q.popleft()
            for x,y in edges:
                if x==u and y not in seen:
                    seen.add(y)
                    q.append(y)
        return sorted(seen)

    if op=="encode":
        s,words=a
        dp=[[] for _ in range(len(s)+1)]
        for i in range(len(s)-1,-1,-1):
            choices=[s[i]]+[w for w in words
                            if w and s.startswith(w,i)]
            dp[i]=min(
                ([w]+dp[i+len(w)] for w in choices),
                key=len
            )
        return dp[0]

    if op=="linear":
        dx,dy,n=a
        x,y=dx*n,dy*n
        return [x,y,3*x-2*y]

    raise ValueError(op)

tasks=[
    ("Compute (37*19-11)/4.",173),
    ("Swap the values 2 and 5.",[5,2]),
    ("Multiply [[1,0,1],[0,1,1]] by its transpose.",
     [[2,1],[1,2]]),
    ("Find nodes reachable from B. Edges: A->B,B->C,C->B,C->D,E->A.",
     ["B","C","D"]),
    ("Minimize tokens encoding ABCDE with dictionary ABC,AB,CDE.",
     ["AB","CDE"]),
    ("Starting at zero, add 2 to x and 3 to y 17 times. Return x,y,3*x-2*y.",
     [34,51,0])
]

vocabulary="""
Select exactly one operation and its arguments.
arithmetic: [x,y,z,w] computes (x*y-z)/w
swap: [x,y]
gram: matrix
reachable: [list of directed edge pairs,start]
encode: [string,list of dictionary words]
linear: [dx,dy,number of steps]
Return JSON with operation and arguments.
"""


number={"type":"number"}
integer={"type":"integer"}
string={"type":"string"}

def array(item,n=None):
    d={"type":"array","items":item}
    if n is not None:
        d.update(minItems=n,maxItems=n)
    return d

def pair(a,b):
    return {
        "type":"array",
        "prefixItems":[a,b],
        "minItems":2,
        "maxItems":2
    }

domains={
    "arithmetic":array(number,4),
    "swap":array(number,2),
    "gram":array(array(number)),
    "reachable":pair(array(array(string,2)),string),
    "encode":pair(string,array(string)),
    "linear":array(integer,3)
}

schema={"oneOf":[
    {
        "type":"object",
        "properties":{
            "operation":{"const":op},
            "arguments":domain
        },
        "required":["operation","arguments"],
        "additionalProperties":False
    }
    for op,domain in domains.items()
]}

rows=[]
for model in ["deepseek-coder:6.7b","llama3:latest"]:
    print("\nMODEL",model,flush=True)
    for task,expected in tasks:
        start=time.monotonic()
        answer=None
        error=None
        tokens=0
        correct=False

        try:
            req=urllib.request.Request(
                "http://127.0.0.1:11434/api/generate",
                data=json.dumps({
                    "model":model,
                    "prompt":vocabulary+"\nTASK: "+task,
                    "format":schema,
                    "stream":False,
                    "keep_alive":"2m",
                    "options":{
                        "temperature":0,
                        "num_ctx":2048,
                        "num_predict":128
                    }
                }).encode(),
                headers={"Content-Type":"application/json"}
            )

            with urllib.request.urlopen(req,timeout=90) as r:
                response=json.load(r)

            tokens=response.get("eval_count",0)
            answer=json.loads(response["response"])
            result=execute(answer["operation"],
                           answer["arguments"])
            correct=result==expected

        except Exception as e:
            error=str(e)

        elapsed=time.monotonic()-start
        rows.append({
            "model":model,"task":task,
            "correct":correct,"seconds":elapsed,
            "tokens":tokens,"answer":answer,"error":error
        })

        print("PASS" if correct else "FAIL",
              round(elapsed,2),"s",tokens,"tokens",
              answer if answer else error,flush=True)

        Path("typed-benchmark.json").write_text(
            json.dumps(rows,indent=2))

print("\n=== RESULTS ===")
for model in sorted({r["model"] for r in rows}):
    rs=[r for r in rows if r["model"]==model]
    n=sum(r["correct"] for r in rs)
    t=sum(r["seconds"] for r in rs)
    print(model,n,"/",len(rs),
          round(t,2),"seconds",
          round(60*n/max(t,1e-9),2),"correct/min")
