import sys
import runpy
import time
import torch
import numpy as np
from learning.base_agent import BaseAgent, AgentMode


from engines.newton_engine import NewtonEngine

original_step = NewtonEngine.step
engine_costs = []

def timed_step(self, *args, **kwargs):
    t = time.perf_counter()
    result = original_step(self, *args, **kwargs)
    engine_costs.append((time.perf_counter()-t)*1000)
    return result

NewtonEngine.step = timed_step

def controlled_test(self, num_episodes):
    self.eval()
    self.set_mode(AgentMode.TEST)

    env = self._env
    engine = env._engine
    char = env._get_char_id()
    pelvis = engine.find_obj_body_id(char,"pelvis")
    assert pelvis >= 0

    trials = []

    with torch.no_grad():
        for disturbed in [False, True]:
            torch.manual_seed(42)
            np.random.seed(42)

            obs, info = env.reset()
            env._tar_change_times.fill_(1e9)

            engine_costs.clear()
            rows = []
            positions = []
            rotations = []
            costs = []

            for tick in range(240):
                direction = 1.0 if tick < 120 else -1.0
                speed = 1.5 if tick < 180 else 0.0

                env._tar_speed.fill_(speed)
                env._tar_dir[:,0] = direction
                env._tar_dir[:,1] = 0
                env._face_dir.copy_(env._tar_dir)

                start = time.perf_counter()

                if tick in (0,120,180):
                    obs = env._compute_obs()
                inference_start = time.perf_counter()
                action, _ = self._decide_action(obs,info)
                inference_ms = (time.perf_counter()-inference_start)*1000

                if disturbed and 60 <= tick < 63:
                    force = torch.tensor(
                        [[0.,300.,0.]],device=env._device)
                    engine.set_body_forces(
                        None,char,pelvis,force)

                physics_start = time.perf_counter()
                obs,reward,done,info = self._step_env(action)
                physics_ms = (time.perf_counter()-physics_start)*1000
                if tick % 15 == 0:
                    print(f"COST inference={inference_ms:.3f} physics_env={physics_ms:.3f}",flush=True)
                costs.append((time.perf_counter()-start)*1000)

                p = engine.get_root_pos(char)[0].cpu().numpy().copy()
                v = engine.get_root_vel(char)[0].cpu().numpy().copy()

                positions.append(
                    engine.get_body_pos(char)[0].cpu().numpy().copy())
                rotations.append(
                    engine.get_body_rot(char)[0].cpu().numpy().copy())

                rows.append([tick/30,speed,direction,*p,*v,
                             int(done[0].item())])

                if tick % 30 == 0 or done[0].item() != 0:
                    print(
                        f"TRIAL={int(disturbed)} T={tick/30:.2f}"
                        f" TARGET={direction*speed:.2f}"
                        f" VX={v[0]:.3f} VY={v[1]:.3f}"
                        f" HEIGHT={p[2]:.3f}"
                        f" DONE={done[0].item()}",
                        flush=True)

                if done[0].item() != 0:
                    break

            name = "force" if disturbed else "control"

            np.savez(
                f"/tmp/mimic-{name}.npz",
                telemetry=np.asarray(rows),
                body_pos=np.asarray(positions),
                body_rot=np.asarray(rotations),
                step_ms=np.asarray(costs))

            print(
                f"SUMMARY {name} ticks={len(rows)}"
                f" mean_ms={np.mean(costs[1:]):.3f}"
                f" p95_ms={np.percentile(costs[1:],95):.3f}",
                flush=True)

            print(f"ENGINE mean_ms={np.mean(engine_costs[1:]):.3f}"
                  f" p95_ms={np.percentile(engine_costs[1:],95):.3f}"
                  f" calls={len(engine_costs)}",flush=True)
            trials.append(len(rows))

    return {
        "mean_return":0.0,
        "mean_ep_len":float(np.mean(trials)),
        "num_eps":2
    }

BaseAgent.test_model = controlled_test

sys.argv = [
    "mimickit/run.py",
    "--arg_file","args/amp_steering_humanoid_args.txt",
    "--engine_config","data/engines/newton_engine.yaml",
    "--model_file","data/models/amp_steering_humanoid_model.pt",
    "--mode","test",
    "--num_envs","1",
    "--devices","cpu",
    "--rand_seed","42",
    "--test_episodes","2",
    "--visualize","false"
]

runpy.run_path("mimickit/run.py",run_name="__main__")
