import re
from pathlib import Path

OPEN = re.compile(
    r'^(\S+)\s+open\s+F=\d+\s+\(([^)]+)\)'
    r'\s+(.+?)\s+\d+\.\d+\s+(?:W\s+)?(\S+)\s*$'
)

def dependencies(lines, root):
    root = str(Path(root).resolve())
    writers = {}
    edges = []

    for line in lines:
        m = OPEN.match(line)
        if not m:
            continue

        time, flags, path, process = m.groups()
        path = "/" + path.lstrip("/")
        path = str(Path(path).resolve())

        if not path.startswith(root + "/"):
            continue

        if "R" in flags and path in writers:
            producer = writers[path]

            if producer != process:
                edges.append({
                    "producer": producer,
                    "consumer": process,
                    "artifact": path,
                    "time": time
                })

        if "W" in flags:
            writers[path] = process

    return edges
