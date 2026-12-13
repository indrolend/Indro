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

    @torch.inference_mode()
    def policy(obs):
        x = torch.as_tensor(obs, dtype=torch.float32).reshape(1,-1)
        x = ((x-mean)/torch.sqrt(var+1e-5)).clamp(-5,5)

        for layer in range(0,14,2):
            p = f"a2c_network.pnn.actors.{os.environ.get('ACTOR', '0')}.{layer}."
            x = F.linear(x, weights[p+"weight"], weights[p+"bias"])
            if layer < 12:
                x = F.silu(x)

        return x.squeeze(0).numpy().clip(-1,1)

    renderer = mujoco.Renderer(env.mj_model, height=480, width=640)
    camera = mujoco.MjvCamera()
    camera.distance = 3.5
    camera.azimuth = 90
    camera.elevation = -15

    output = Path("../phc_policy_" + os.environ.get("ACTOR", "0") + ".mp4").resolve()
    costs = []

    with imageio.get_writer(str(output), fps=round(1/env.dt)) as video:
        for i in range(300):
            start = time.perf_counter()
            action = np.zeros(69) if os.environ.get('ACTOR') == 'zero' else policy(obs)
            assert np.isfinite(action).all()
            obs, reward, terminated, truncated, info = env.step(action)
            costs.append((time.perf_counter()-start)*1000)
            if i < 5:
                print("STEP", i+1, "HEIGHT", round(float(env.mj_data.qpos[2]),3),
                      "ACTION_RMS", round(float(np.sqrt(np.mean(action**2))),3),
                      "REWARD", reward)

            camera.lookat[:] = env.mj_data.xpos[1]
            renderer.update_scene(env.mj_data, camera=camera)
            video.append_data(renderer.render())

            if terminated or truncated:
                print("EPISODE_END", i+1, terminated, truncated)
                break

    print("STEPS", len(costs))
    print("CONTROL_MEAN_MS", np.mean(costs))
    print("CONTROL_P95_MS", np.percentile(costs,95))
    print("VIDEO", output)

    renderer.close()
    env.close()

if __name__ == "__main__":
    main()
