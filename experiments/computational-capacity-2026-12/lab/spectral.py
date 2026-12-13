import json
import numpy as np
from pathlib import Path

d = json.loads(Path("kernel.json").read_text())
names = d["functions"]
state = d["state"]

R = np.array(d["R"], dtype=float)
W = np.array(d["W"], dtype=float)
A = np.array(d["A"], dtype=float)

X = np.concatenate([R, W], axis=1)
U, s, Vt = np.linalg.svd(X, full_matrices=False)

energy = s**2
cumulative = np.cumsum(energy) / energy.sum()

print("=== DIMENSIONALITY ===")
print("Shape:", X.shape)
print("Rank:", np.linalg.matrix_rank(X))
print("Singular values:", s[:15].round(3).tolist())

for threshold in [.5, .8, .9, .95, .99]:
    print("Energy", threshold,
          "dimensions", int(np.searchsorted(cumulative, threshold)+1))

print("\n=== DOMINANT STATE MODES ===")
labels = ["R:"+x for x in state] + ["W:"+x for x in state]

for i in range(5):
    indices = np.argsort(abs(Vt[i]))[-6:][::-1]
    print("MODE", i+1, [
        (labels[j], round(float(Vt[i,j]),3))
        for j in indices
    ])

K = R @ W.T + W @ R.T
np.fill_diagonal(K, 0)

def components(M):
    remaining = set(range(len(M)))
    result = []
    while remaining:
        stack = [remaining.pop()]
        group = []
        while stack:
            i = stack.pop()
            group.append(i)
            neighbors = set(np.flatnonzero(M[i])) & remaining
            remaining -= neighbors
            stack.extend(neighbors)
        result.append(sorted(group))
    return sorted(result, key=len, reverse=True)

groups = components(K)

print("\n=== STATE COUPLING COMPONENTS ===")
print("Sizes:", [len(g) for g in groups])
print("Isolated scopes:", sum(len(g)==1 for g in groups))

g = groups[0]
M = K[np.ix_(g,g)]
degree = M.sum(axis=1)
L = np.diag(degree)-M
eigenvalues, eigenvectors = np.linalg.eigh(L)

print("\n=== LAPLACIAN SPECTRUM ===")
print(eigenvalues[:15].round(5).tolist())

if len(g)>1:
    v = eigenvectors[:,1]
    order = np.argsort(v)
    best = None

    for k in range(1,len(g)):
        left,right = order[:k],order[k:]
        cut = M[np.ix_(left,right)].sum()
        volume = min(degree[left].sum(),degree[right].sum())
        if volume:
            score = cut/volume
            if best is None or score<best[0]:
                best = (score,left,right)

    if best:
        score,left,right = best
        print("Conductance:", round(float(score),4))
        print("PARTITION A:", [names[g[i]] for i in left])
        print("PARTITION B:", [names[g[i]] for i in right])

print("\n=== STATE MUTATION EQUIVALENCE ===")
for i in range(len(state)):
    for j in range(i+1,len(state)):
        if W[:,i].any() and np.array_equal(W[:,i],W[:,j]):
            print(state[i], "<=>", state[j])

np.savez_compressed(
    "spectral.npz",
    R=R,W=W,A=A,X=X,K=K,
    U=U,s=s,Vt=Vt,L=L,
    eigenvalues=eigenvalues,
    eigenvectors=eigenvectors,
    component=np.array(g),
    functions=np.array(names),
    state=np.array(state),
    sourceHash=np.array(d["sourceHash"])
)
