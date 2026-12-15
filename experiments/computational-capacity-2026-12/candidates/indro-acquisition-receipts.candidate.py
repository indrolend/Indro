"""Proposed offline acquisition gate for normalized, trusted runner receipts.

The receipt adapter must obtain fields from runner evidence and CTest output.
This module checks consistency. It neither authenticates receipts nor runs argv.
"""

from pathlib import PurePosixPath
import re

PIN = "3719f477ccdef45b420a3bfc828833e6d9baf178"
TARGET = "EnemyLocomotionTest"
HEX64 = re.compile(r"[0-9a-f]{64}")


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def acquire(build, test):
    """Retain a reviewed build/test shape and its training example's provenance."""
    for row in (build, test):
        require(row["source_before"] == row["source_after"] == PIN, "unexpected source")
        require(row["clean_before"] is True and row["clean_after"] is True, "dirty source")
        require(type(row["exit_code"]) is int and row["exit_code"] == 0, "failed operation")
        require(bool(row["id"]), "missing durable operation ID")
        require(HEX64.fullmatch(row["configuration_sha256"]), "missing configuration identity")
    require(build["id"] != test["id"], "operation IDs must differ")
    require(build["configuration_sha256"] == test["configuration_sha256"], "configuration mismatch")
    require(build["workspace_id"] and build["workspace_id"] == test["workspace_id"], "workspace mismatch")
    require(build["target"] == test["ctest_name"] == TARGET, "unexpected acquisition target")
    require(test["tests_passed"] == [TARGET] and test["tests_failed"] == [], "expected exactly one passing test")
    require(build["artifact"] == test["ctest_executable"], "CTest mapping mismatch")
    artifact = PurePosixPath(build["artifact"])
    require(not artifact.is_absolute() and ".." not in artifact.parts
            and ":" not in str(artifact) and "\\" not in str(artifact)
            and artifact.name in (TARGET, TARGET + ".exe"), "invalid artifact path")
    digest = build["artifact_sha256"]
    require(HEX64.fullmatch(digest), "missing artifact identity")
    require(digest == test["artifact_before_sha256"] == test["artifact_after_sha256"],
            "executable changed or was not the built artifact")
    return {
        "procedure": "build_registered_target_then_run_exact_ctest",
        "parameter": "registered_target",
        "training_target": TARGET,
        "source": PIN,
        "configuration_sha256": build["configuration_sha256"],
        "operation_ids": [build["id"], test["id"]],
        "artifact_sha256": digest,
        "dependency_evidence": "CTest mapping and matching executable hashes",
        "held_out_verification": None,
    }
