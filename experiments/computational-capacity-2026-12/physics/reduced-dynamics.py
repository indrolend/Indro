"""Evaluate fixed reduced models on whole held-out episodes."""
import json
from pathlib import Path
from timeit import repeat

import numpy as np


def main():
    path = Path(__file__).with_name("mimickit-live.npz")
    with np.load(path, allow_pickle=False) as data:
        q, v = (data[key][:, 0].astype(float) for key in ("dof_pos", "dof_vel"))
        episode = data["episode"]
        forces = data["ground_contact_forces"][:, 0]
        root_velocity = data["root_vel"][:, 0]
    ids, lengths = np.unique(episode, return_counts=True)
    train = episode == ids[np.argmax(lengths)]
    center = q[train].mean(axis=0)
    x = q - center
    norm = np.linalg.norm
    for weight, rank in [(0.25, 8), (0.25, 12), (0.25, 16), (0.5, 16), (0.75, 16), (0.25, 28)]:
        z = np.vstack((np.sqrt(1-weight)*x[train]/norm(x[train]),
                       np.sqrt(weight)*v[train]/norm(v[train])))
        basis = np.linalg.svd(z, full_matrices=False)[2][:rank].T
        state = np.column_stack((x @ basis, v @ basis / 30))
        test = ~train
        result = {"rank": rank, "velocity_weight": weight,
                  "energy_retained": [1-(norm(a[test]-a[test]@basis@basis.T)/norm(a[test]))**2
                                      for a in (x, v)]}
        operators = {}
        for horizon in (1, 5, 15, 30):
            starts = np.arange(len(q)-horizon)
            valid = episode[starts] == episode[starts+horizon]
            fit = starts[valid & train[starts]]
            check = starts[valid & ~train[starts]]
            target = q[check+horizon]
            direct = np.linalg.lstsq(state[fit], state[fit+horizon], rcond=None)[0]
            if horizon == 1:
                transition = direct
                result["spectral_radius"] = float(max(abs(np.linalg.eigvals(transition))))
            power = np.linalg.matrix_power(transition, horizon)
            predict = (state[check] @ power)[:, :rank] @ basis.T
            residual = q[check] + predict - x[check] @ basis @ basis.T
            def rmse(values):
                return float(np.sqrt(np.mean((values-target)**2)))
            previous = np.maximum(check-1, 0)
            delta = (q[check]-q[previous]) * (episode[check]==episode[previous])[:, None]
            operators[horizon] = dict(count=len(check), static=rmse(q[check]),
                finite_difference=rmse(q[check]+horizon*delta), residual=rmse(residual),
                repeated=rmse(predict+center),
                direct=rmse((state[check]@direct)[:, :rank]@basis.T+center),
                direct_residual=rmse(q[check]+(state[check]@direct)[:, :rank]@basis.T
                                     -x[check]@basis@basis.T),
                composition=float(norm(direct-power)/norm(direct)))
            if (weight, rank) != (0.25, 12):
                continue
            # Only initial observed context is available at prediction time.
            # A fixed training-independent threshold separates loaded bodies.
            for name, context in (("contact", (norm(forces, axis=2)>20).astype(float)),
                                  ("root_velocity", root_velocity)):
                design = np.column_stack((state[fit], context[fit]))
                matrix = np.linalg.lstsq(design, state[fit+horizon], rcond=None)[0]
                inputs = np.column_stack((state[check], context[check]))
                decoded = (inputs @ matrix)[:, :rank] @ basis.T
                operators[horizon][name] = dict(
                    residual=rmse(q[check]+decoded-x[check]@basis@basis.T),
                    coefficients=matrix.size,
                    batch_us=min(repeat(lambda: inputs @ matrix, number=500, repeat=3))*2000)
        result["horizons"] = operators
        print(json.dumps(result))


if __name__ == "__main__":
    main()
