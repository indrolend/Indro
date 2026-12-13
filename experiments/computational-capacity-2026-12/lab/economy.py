import json,subprocess,tempfile,time,statistics
from pathlib import Path

procedure=json.loads(Path("induced-procedure.json").read_text())
ablation=json.loads(Path("procedure-ablation.json").read_text())

template=procedure["compile"]
flags=[a for a in template if a.startswith("-") and a!="-o"]
valid=[r for r in ablation if all(r["contracts"].values())]

code="""
#include <cstdint>
#include <cstdlib>
#include <iostream>
int main(int argc,char** argv){
    uint64_t n=std::strtoull(argv[1],nullptr,10);
    uint64_t x=1;
    for(uint64_t i=0;i<n;i++){
        x^=x<<13;
        x^=x>>7;
        x^=x<<17;
    }
    std::cout<<x;
}
"""

rows=[]

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    src=root/"work.cpp"
    src.write_text(code)

    for i,r in enumerate(valid):
        binary=root/str(i)
        bindings={"$0":str(src),"$1":str(binary)}
        argv=[bindings.get(a,a) for a in template
              if a not in flags or a in r["flags"]]

        builds=[]
        runs=[]
        outputs=[]

        for _ in range(3):
            t=time.perf_counter()
            subprocess.run(argv,cwd=root,check=True,
                           capture_output=True)
            builds.append(time.perf_counter()-t)

        for _ in range(5):
            t=time.perf_counter()
            result=subprocess.check_output(
                [str(binary),"50000000"],text=True)
            runs.append(time.perf_counter()-t)
            outputs.append(result)

        assert len(set(outputs))==1

        rows.append({
            "flags":r["flags"],
            "build":statistics.median(builds),
            "run":statistics.median(runs),
            "bytes":binary.stat().st_size,
            "output":outputs[0]
        })

assert len({r["output"] for r in rows})==1

print("=== MEASURED ECONOMY ===")
for r in rows:
    print(r["flags"],
          "build_ms",round(r["build"]*1000,2),
          "run_ms",round(r["run"]*1000,2),
          "bytes",r["bytes"])

print("\n=== OPTIMAL CONFIGURATION ===")
for n in [1,2,5,10,100,1000]:
    best=min(rows,key=lambda r:r["build"]+n*r["run"])
    print("executions",n,best["flags"],
          "total_s",round(best["build"]+n*best["run"],3))

print("\n=== CROSSOVER ===")
a,b=rows
delta=a["run"]-b["run"]
if delta:
    n=(b["build"]-a["build"])/delta
    print("Equal-cost execution count:",round(n,3))
else:
    print("No measured runtime difference")

Path("procedure-economy.json").write_text(
    json.dumps(rows,indent=2))
