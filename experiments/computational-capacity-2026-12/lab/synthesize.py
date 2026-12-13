import json,subprocess,tempfile,time
from pathlib import Path
from collections import Counter

edges=json.loads(Path("execution-dependencies.json").read_text())

groups={}
for e in edges:
    p=e["producerArgv"]
    c=e["consumerArgv"]
    key=(p[0],len(p),len(c),
         tuple(a for a in p if a.startswith("-")))
    groups.setdefault(key,[]).append(e)

group=max(groups.values(),key=len)
assert len(group)>=3

def flatten(e):
    return e["producerArgv"]+e["consumerArgv"]

train=[flatten(e) for e in group[:2]]
held=flatten(group[2])
columns=list(zip(*train))

template=[]
variables={}
for col in columns:
    if len(set(col))==1:
        template.append(col[0])
    else:
        if col not in variables:
            variables[col]="$"+str(len(variables))
        template.append(variables[col])

def bind(values):
    bindings={}
    for t,v in zip(template,values):
        if t in variables.values():
            if t in bindings and bindings[t]!=v:
                return None
            bindings[t]=v
        elif t!=v:
            return None
    return bindings

split=len(group[0]["producerArgv"])
compile_template=template[:split]
execute_template=template[split:]

print("=== INDUCED PROCEDURE ===")
print("Compile:",compile_template)
print("Execute:",execute_template)
print("Parameters:",len(variables))

bindings=bind(held)
assert bindings is not None
print("Held-out structural validation: PASS")

output_var=compile_template[compile_template.index("-o")+1]
assert execute_template[0]==output_var

source_vars=[v for v in variables.values() if v!=output_var]
assert len(source_vars)==1

def instantiate(command,bindings):
    return [bindings.get(a,a) for a in command]

with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    source=root/"experiment.cpp"
    binary=root/"experiment"

    source.write_text("""
#include <iostream>
int main() {
    std::cout << 37 * 19 - 11 << std::endl;
}
""")

    bindings={
        source_vars[0]:str(source),
        output_var:str(binary)
    }

    start=time.perf_counter()

    subprocess.run(
        instantiate(compile_template,bindings),
        cwd=root,check=True,capture_output=True
    )

    result=subprocess.run(
        instantiate(execute_template,bindings),
        cwd=root,check=True,capture_output=True,text=True
    )

    assert result.stdout.strip()=="692"

    print("Independent execution: PASS")
    print("Observed:",result.stdout.strip())
    print("Elapsed ms:",round(
        (time.perf_counter()-start)*1000,3))

Path("induced-procedure.json").write_text(json.dumps({
    "compile":compile_template,
    "execute":execute_template,
    "parameters":list(variables.values()),
    "trainingReceipts":[e["producer"] for e in group[:2]],
    "heldOutReceipt":group[2]["producer"],
    "verified":True
},indent=2))
