import acquire as a
import tempfile
import subprocess
from pathlib import Path

def test_acquisition():
    with tempfile.TemporaryDirectory() as d:
        root = Path(d) / "repo"
        root.mkdir()
        db = Path(d) / "cache.sqlite"

        def git(*args):
            subprocess.run(
                ["git", "-C", str(root), *args],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL
            )

        def commit():
            git("add", ".")
            git("-c", "user.name=Test",
                "-c", "user.email=test@example.invalid",
                "commit", "-qm", "test")

        def run(label, reads):
            result, metrics = a.acquire([root], db)
            assert metrics["reads"] == reads, metrics
            print(label, "PASS", "reads", reads)
            return result

        git("init", "-q")
        (root/"a.txt").write_text("python alpha.py\n")
        (root/"b.txt").write_text("node beta.mjs\n")
        commit()

        cold = run("COLD", 2)
        assert cold[str(root)] == [
            ("node", "beta.mjs", "mjs"),
            ("python", "alpha.py", "py")
        ]
        assert run("WARM", 0) == cold

        (root/"a.txt").write_text("python gamma.py\n")
        commit()
        changed = run("ONE_CHANGED", 1)
        assert changed != cold
        fresh, _ = a.acquire([root], Path(d)/"reference.sqlite")
        assert changed == fresh

        (root/"a.txt").write_text("python alpha.py\n")
        commit()
        assert run("RESTORED", 0) == cold

        (root/"b.txt").unlink()
        commit()
        deleted = run("DELETED", 0)
        assert deleted[str(root)] == [
            ("python", "alpha.py", "py")
        ]

        identity = a.algorithm_identity
        try:
            a.algorithm_identity = lambda: "test-" + identity()
            assert run("ALGORITHM_INVALIDATED", 1) == deleted
            assert run("NEW_ALGORITHM_WARM", 0) == deleted
        finally:
            a.algorithm_identity = identity

    print("VERIFIED: PASS")

if __name__ == "__main__":
    test_acquisition()
