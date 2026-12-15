import hashlib
import inspect
import re
import sqlite3
import subprocess
import time
from pathlib import Path

PATTERN = (
    rb'\b(python[0-9.]*|node|ruby|bash|zsh|pwsh)\s+'
    rb'([\w./-]+\.([a-zA-Z0-9]+))'
)

def analyze(data):
    if b"\0" in data:
        return []
    return sorted(set(
        tuple(x.decode("ascii") for x in match)
        for match in re.findall(PATTERN, data)
    ))

def algorithm_identity():
    return hashlib.sha256(
        inspect.getsource(analyze).encode() + PATTERN
    ).hexdigest()

def acquire(roots, database):
    import json

    start = time.perf_counter()
    algorithm = algorithm_identity()
    reads = hits = bytes_read = 0
    results = {}

    with sqlite3.connect(database) as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS analysis (
                algorithm TEXT,
                object TEXT,
                result TEXT NOT NULL,
                PRIMARY KEY (algorithm, object)
            )
        """)

        for root in roots:
            raw = subprocess.check_output(
                ["git", "ls-tree", "-r", "-z", "HEAD"],
                cwd=root
            )

            objects = [
                meta.split()[2]
                for entry in raw.split(b"\0") if entry
                for meta, path in [entry.split(b"\t", 1)]
                if meta.split()[1] == b"blob"
            ]

            evidence = set()

            with subprocess.Popen(
                ["git", "cat-file", "--batch"],
                cwd=root,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE
            ) as p:
                for oid in objects:
                    key = (algorithm, oid.decode())

                    row = db.execute(
                        "SELECT result FROM analysis "
                        "WHERE algorithm=? AND object=?",
                        key
                    ).fetchone()

                    if row is not None:
                        found = json.loads(row[0])
                        hits += 1
                    else:
                        p.stdin.write(oid + b"\n")
                        p.stdin.flush()

                        header = p.stdout.readline().split()
                        assert len(header) == 3
                        assert header[0] == oid
                        assert header[1] == b"blob"

                        size = int(header[2])
                        data = p.stdout.read(size)
                        assert len(data) == size
                        assert p.stdout.read(1) == b"\n"

                        found = analyze(data)
                        reads += 1
                        bytes_read += size

                        db.execute(
                            "INSERT INTO analysis VALUES (?,?,?)",
                            (*key, json.dumps(found))
                        )

                    evidence.update(map(tuple, found))

            results[str(root)] = sorted(evidence)

    return results, {
        "algorithm": algorithm[:16],
        "repositories": len(results),
        "reads": reads,
        "hits": hits,
        "bytes": bytes_read,
        "ms": round((time.perf_counter()-start)*1000, 3)
    }

if __name__ == "__main__":
    import json
    import sys

    roots = sorted(
        p for p in (Path.home()/"Projects").iterdir()
        if (p/".git").exists()
    )

    results, metrics = acquire(roots, sys.argv[1])

    metrics["result_hash"] = hashlib.sha256(
        json.dumps(results, sort_keys=True).encode()
    ).hexdigest()

    print(json.dumps(metrics))
