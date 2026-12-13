# December 13 reproduction

Fetched research tips matched the handoff. Indro was at e151f6b2, Digital Breakdown at 3719f477, and the website at 04cfa498. The native build and research ran in separate detached worktrees.

## Native baseline — RETAIN

Configure with `cmake -S . -B build-baseline -DDB_STOREFRONT_RELEASE=OFF`. Build with `cmake --build build-baseline --config Release --parallel 6 --target EnemyLocomotionTest DataEngineCheckpointTest DigitalBreakdown`. Run `ctest --test-dir build-baseline -C Release -R 'EnemyLocomotionTest|DataEngineCheckpointTest' --output-on-failure`.

Both tests passed in 0.69 seconds total. The desktop smoke test passed in room 1. The Windows Release executable SHA-256 was `3aa28db9d0432cda7a923c6924dc073e5f6a14c3b6cc6f093c157472dcfd8128`. Use its `--evidence-scenario enemy-obstruction --evidence-output <empty-directory>` entrypoint for comparison with future candidates.

## Reduced prediction — RETAIN the reproducer, ARCHIVE the tested added features

With NumPy available, run `python physics/reduced-dynamics.py` from this archive. It uses the adjacent NPZ without policy weights, donor engines, or retraining. The longest episode supplies the fit and the shorter runs supply evaluation. Rank 12 and weight 0.25 reproduce 89.26% position energy, 83.76% velocity energy, and a spectral radius of 0.98061. Using all valid starts gives one-step residual RMSE 0.09341 versus 0.11746 for the finite-difference baseline. The starting-sample convention differs slightly from the handoff's aggregate.

At one step, initial contact flags and root velocity give RMSE 0.09420 and 0.09608. These first features increase the model size from 576 coefficients to 936 and 648, respectively. At longer horizons compare the direct residual column against the direct conditioned models. The reported microseconds measure only multiplying a held-out batch. They do not include feature construction, fitting, or simulation. The long-horizon operators are separately fitted, so this experiment does not test switching contact models or conditioned compositional closure. The small dataset and reuse of earlier experimental episodes limit generalization claims.
