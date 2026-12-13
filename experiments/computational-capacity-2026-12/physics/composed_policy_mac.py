import json
import os
from pathlib import Path
from hydra import initialize_config_dir, compose
import numpy as np
import torch
import torch.nn.functional as F
import mujoco
import imageio.v2 as imageio
import time

def main():
    from phc_mjx.envs.humanoid_im import HumanoidIm

    torch.set_num_threads(1)

    with initialize_config_dir(
        config_dir=str(Path("phc_mjx/cfg").resolve()),
        version_base=None
    ):
        cfg = compose(config_name="config", overrides=[
            "headless=True",
            "num_threads=1",
            "test=True",
            "env.render_mode=rgb_array",
            "env.self_obs_v=2",
            "env.im_obs_v=2",
            "env.im_reward_v=2",
            "env.motion_file=sample_data/amass_isaac_standing_upright_slim.pkl"
        ])

    env = HumanoidIm(cfg)
    result = env.reset()
    obs = result[0] if isinstance(result, tuple) else result

    print("OBSERVATIONS", np.asarray(obs).shape, flush=True)
    print("MOTORS", env.mj_model.nu, flush=True)

    c = torch.load(
        "../PHC/output/HumanoidIm/phc_3/Humanoid.pth",
        map_location="cpu", weights_only=True
    )

    mean = c["running_mean_std"]["running_mean"].float()
    var = c["running_mean_std"]["running_var"].float()
    weights = c["model"]

    assert np.asarray(obs).size == mean.numel()
    assert env.mj_model.nu == 69


    composer = torch.load(
        "../PHC/output/HumanoidIm/phc_comp_3/Humanoid.pth",
        map_location="cpu", weights_only=True
    )
    cm = composer["running_mean_std"]["running_mean"].float()
    cv = composer["running_mean_std"]["running_var"].float()
    cw = composer["model"]

    def network(x, parameters, prefix, final_activation=False):
        for layer in range(0,14,2):
            p = f"{prefix}.{layer}."
            x = F.linear(x, parameters[p+"weight"], parameters[p+"bias"])
            if layer < 12 or final_activation:
                x = F.silu(x)
        return x

    @torch.inference_mode()
    def policy(obs):
        raw = torch.as_tensor(obs,dtype=torch.float32).reshape(1,-1)
        sp = ((raw-mean)/torch.sqrt(var+1e-5)).clamp(-5,5)
        sc = ((raw-cm)/torch.sqrt(cv+1e-5)).clamp(-5,5)

        w = network(sc,cw,"a2c_network.composer",True).clamp(-1,1)

        actions = torch.stack([
            network(sp,weights,f"a2c_network.pnn.actors.{i}")
            for i in range(3)
        ],dim=1)

        action = (w[:,:,None]*actions).sum(dim=1)

        return action.squeeze(0).numpy()

    renderer = mujoco.Renderer(env.mj_model, height=480, width=640)
    camera = mujoco.MjvCamera()
    camera.distance = 3.5
    camera.azimuth = 90
    camera.elevation = -15

    output = Path("../phc_extended_" + os.environ.get("ACTOR", "0") + ".mp4").resolve()
    costs = []
    telemetry = []
    m, d = env.mj_model, env.mj_data

    metadata = {
        "dt": float(env.dt),
        "physics_dt": float(m.opt.timestep),
        "bodies": [
            mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_BODY, j)
            for j in range(m.nbody)
        ],
        "parents": m.body_parentid.tolist(),
        "masses": m.body_mass.tolist(),
        "joints": [
            mujoco.mj_id2name(m, mujoco.mjtObj.mjOBJ_JOINT, j)
            for j in range(m.njnt)
        ],
        "joint_axes": m.jnt_axis.tolist(),
        "joint_ranges": m.jnt_range.tolist(),
        "joint_qposadr": m.jnt_qposadr.tolist(),
        "joint_dofadr": m.jnt_dofadr.tolist(),
        "actuator_trnid": m.actuator_trnid.tolist(),
        "actuator_gear": m.actuator_gear.tolist(),
        "geom_bodyid": m.geom_bodyid.tolist(),
        "geom_type": m.geom_type.tolist(),
        "geom_size": m.geom_size.tolist(),
        "geom_pos": m.geom_pos.tolist(),
        "geom_quat": m.geom_quat.tolist()
    }

    def snapshot():
        return {
            "time": float(d.time),
            "qpos": d.qpos.tolist(),
            "qvel": d.qvel.tolist(),
            "xpos": d.xpos.tolist(),
            "xquat": d.xquat.tolist(),
            "xipos": d.xipos.tolist(),
            "cvel": d.cvel.tolist(),
            "observation": np.asarray(obs).tolist()
        }

    initial = snapshot()

    with imageio.get_writer(str(output), fps=round(1/env.dt)) as video:
        for i in range(300):
            start = time.perf_counter()
            action = np.zeros(69) if os.environ.get('ACTOR') == 'zero' else policy(obs)
            assert np.isfinite(action).all()
            obs, reward, terminated, truncated, info = env.step(action)
            costs.append((time.perf_counter()-start)*1000)
            if i % 30 == 0:
                print("STEP", i+1, "HEIGHT", round(float(env.mj_data.qpos[2]),3),
                      "ACTION_RMS", round(float(np.sqrt(np.mean(action**2))),3),
                      "REWARD", reward)

            contacts = []
            for j in range(d.ncon):
                c = d.contact[j]
                force = np.zeros(6)
                mujoco.mj_contactForce(m, d, j, force)
                contacts.append({
                    "geom": [int(c.geom1), int(c.geom2)],
                    "position": c.pos.tolist(),
                    "frame": c.frame.tolist(),
                    "force": force.tolist(),
                    "distance": float(c.dist)
                })

            frame = snapshot()
            frame.update({
                "step": i+1,
                "action": action.tolist(),
                "ctrl": d.ctrl.tolist(),
                "actuator_force": d.actuator_force.tolist(),
                "qfrc_actuator": d.qfrc_actuator.tolist(),
                "qfrc_constraint": d.qfrc_constraint.tolist(),
                "contacts": contacts,
                "reward": float(reward),
                "terminated": bool(terminated),
                "truncated": bool(truncated)
            })
            telemetry.append(frame)

            camera.lookat[:] = env.mj_data.xpos[1]
            renderer.update_scene(env.mj_data, camera=camera)
            video.append_data(renderer.render())

            if truncated:
                print("EPISODE_END", i+1, terminated, truncated)
                break

    target = Path("../telemetry_" + os.environ.get("ACTOR", "0") + ".json")
    target.write_text(json.dumps({
        "metadata": metadata,
        "initial": initial,
        "frames": telemetry
    }, separators=(",", ":")))
    print("TELEMETRY", target, target.stat().st_size)
    print("STEPS", len(costs))
    print("CONTROL_MEAN_MS", np.mean(costs))
    print("CONTROL_P95_MS", np.percentile(costs,95))
    print("VIDEO", output)

    renderer.close()
    env.close()

if __name__ == "__main__":
    main()
