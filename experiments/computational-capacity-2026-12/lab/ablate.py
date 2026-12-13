import json,itertools,subprocess,tempfile,time
from pathlib import Path

p=json.loads(Path("induced-procedure.json").read_text())
template=p["compile"]
flags=[a for a in template
       if a.startswith("-") and a!="-o"]

fixtures={
    "basic":(
        "#include <iostream>\n"
        "int main(){std::cout << 692;}",
        "692"
    ),
    "cpp17":(
        "#include <optional>\n"
        "#include <iostream>\n"
        "int main(){std::optional<int> x=692;"
        "std::cout << x.value();}",
        "692"
    ),
    "include":(
        "#include <contract.hpp>\n"
        "#include <iostream>\n"
        "int main(){std::cout << VALUE;}",
        "692"
    )
}

rows=[]

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/"game").mkdir()
    (root/"game/contract.hpp").write_text(
        "#define VALUE 692\n")

    for bits in itertools.product([0,1],repeat=len(flags)):
        keep={f for f,b in zip(flags,bits) if b}
        command=[a for a in template
                 if a not in flags or a in keep]

        results={}
        elapsed=0

        for name,(code,expected) in fixtures.items():
            src=root/(name+".cpp")
            binary=root/name
            src.write_text(code)
            binary.unlink(missing_ok=True)

            bindings={"$0":str(src),"$1":str(binary)}
            argv=[bindings.get(a,a) for a in command]

            start=time.perf_counter()

            build=subprocess.run(
                argv,cwd=root,capture_output=True)

            ok=False
            if build.returncode==0:
                run=subprocess.run(
                    [str(binary)],cwd=root,
                    capture_output=True,text=True)
                ok=run.returncode==0 and run.stdout==expected

            elapsed+=time.perf_counter()-start
            results[name]=ok

        rows.append({
            "flags":sorted(keep),
            "contracts":results,
            "seconds":elapsed
        })

        print("".join(map(str,bits)),
              sorted(keep),
              "".join("1" if v else "0"
                      for v in results.values()),
              round(elapsed,3),"s",flush=True)

valid=[r for r in rows if all(r["contracts"].values())]
minimal=min(valid,key=lambda r:(len(r["flags"]),r["seconds"]))

print("\n=== MINIMAL OBSERVED PROCEDURE ===")
print(json.dumps(minimal,indent=2))

Path("procedure-ablation.json").write_text(
    json.dumps(rows,indent=2))
