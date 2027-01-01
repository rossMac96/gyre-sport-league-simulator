"""Bake the athlete.

Input is CC0: Blender Studio's human base meshes (two realistic bodies that share one
topology) and Quaternius' Universal Animation Library. Output is one binary, read by
src/athlete/asset.ts: a single morphable body (male -> female is a vertex delta, so a
squad is a continuum of builds rather than two), a kit and boots cut from that same
body so they morph and skin with it, a wardrobe of hair, a light LOD of the lot, and
the clips as rotations relative to a T pose.

  blender -b --python tools/bake_athlete.py -- <human_base_meshes_bundle.blend> <UAL1.glb> <UAL2.glb> <out.bin>
"""
import bpy, sys, json, math, struct
import numpy as np
from mathutils import Vector, Quaternion, Matrix, noise
from mathutils.kdtree import KDTree

HBM, UAL1, UAL2, OUT = sys.argv[sys.argv.index("--") + 1:][:4]
bpy.ops.wm.open_mainfile(filepath=HBM, load_ui=False, use_scripts=False)

def coords(me):
    a = np.empty(len(me.vertices) * 3, np.float64); me.vertices.foreach_get("co", a); return a.reshape(-1, 3)

src = bpy.data.objects["GEO-body_male_realistic"].data
M, F = coords(src), coords(bpy.data.objects["GEO-body_female_realistic"].data)
for A in (M, F): A[:, 2] -= A[:, 2].min()
faces = [tuple(p.vertices) for p in src.polygons]
NV = len(M)

# ---- joints, measured on the male and carried to the female through the topology ----
J = {
 "pelvis": (0, -.005, .95), "spine1": (0, -.008, 1.04), "spine2": (0, .005, 1.16), "spine3": (0, .012, 1.28), "neck": (0, .012, 1.44), "head": (0, -.03, 1.52),
 "clav_l": (.028, -.02, 1.405), "uarm_l": (.186, .012, 1.368), "larm_l": (.29, .004, 1.095), "hand_l": (.379, -.082, .868),
 "fing1_l": (.411, -.12, .786), "fing2_l": (.424, -.128, .745), "thumb_l": (.378, -.122, .832),
 "thigh_l": (.098, .0, .905), "calf_l": (.134, .014, .485), "foot_l": (.172, .05, .088), "toe_l": (.222, -.082, .028),
}
TIP = {"head": (0, -.04, 1.69), "fing2_l": (.425, -.12, .70), "thumb_l": (.398, -.17, .772), "toe_l": (.243, -.17, .018)}
ORDER = ["pelvis", "spine1", "spine2", "spine3", "neck", "head"]
PARENT = {"pelvis": None, "spine1": "pelvis", "spine2": "spine1", "spine3": "spine2", "neck": "spine3", "head": "neck"}
CH = {"clav": "spine3", "uarm": "clav", "larm": "uarm", "hand": "larm", "fing1": "hand", "fing2": "fing1", "thumb": "hand", "thigh": "pelvis", "calf": "thigh", "foot": "calf", "toe": "foot"}
for s in "lr":
    for c, p in CH.items():
        ORDER.append(f"{c}_{s}"); PARENT[f"{c}_{s}"] = p if p in ("spine3", "pelvis") else f"{p}_{s}"
mir = lambda v: (-v[0], v[1], v[2])
for d in (J, TIP):
    for k in list(d):
        if k.endswith("_l"): d[k[:-1] + "r"] = mir(d[k])
def carry(p, k=60):
    d = np.linalg.norm(M - np.array(p), axis=1); i = np.argsort(d)[:k]; w = 1 / (d[i] + .02) ** 2; w /= w.sum()
    return np.array(p) + ((F[i] - M[i]) * w[:, None]).sum(0)
JM = np.array([J[b] for b in ORDER]); JF = np.array([carry(J[b]) for b in ORDER])
for i, b in enumerate(ORDER):
    if "_" not in b: JF[i, 0] = 0
CHILD = {"pelvis": "spine1", "spine1": "spine2", "spine2": "spine3", "spine3": "neck", "neck": "head"}
for s in "lr":
    for a, b in (("clav", "uarm"), ("uarm", "larm"), ("larm", "hand"), ("hand", "fing1"), ("fing1", "fing2"), ("thigh", "calf"), ("calf", "foot"), ("foot", "toe")): CHILD[f"{a}_{s}"] = f"{b}_{s}"
def tip(b, js, body):
    if b in CHILD: return js[ORDER.index(CHILD[b])]
    return np.array(TIP[b]) if body == "m" else carry(TIP[b])

# ---- weights: Blender's heat solve on the male ----
sc = bpy.data.scenes.new("bake"); bpy.context.window.scene = sc
me = bpy.data.meshes.new("body"); me.from_pydata(M.tolist(), [], faces); me.update()
ob = bpy.data.objects.new("body", me); sc.collection.objects.link(ob)
arm = bpy.data.armatures.new("rig"); ao = bpy.data.objects.new("rig", arm); sc.collection.objects.link(ao)
bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode="EDIT")
for i, b in enumerate(ORDER):
    e = arm.edit_bones.new(b); e.head = Vector(JM[i]); e.tail = Vector(tip(b, JM, "m"))
    if PARENT[b]: e.parent = arm.edit_bones[PARENT[b]]
bpy.ops.object.mode_set(mode="OBJECT")
ob.select_set(True); ao.select_set(True); bpy.ops.object.parent_set(type="ARMATURE_AUTO")
W = np.zeros((NV, len(ORDER)))
gi = {g.index: ORDER.index(g.name) for g in ob.vertex_groups}
for v in me.vertices:
    for g in v.groups: W[v.index, gi[g.group]] = g.weight
assert (W.sum(1) > 0).mean() > .98, "heat weighting failed"
W[W.sum(1) == 0, 0] = 1
W /= W.sum(1, keepdims=True)
B = {b: i for i, b in enumerate(ORDER)}
print("weights ok")

nbr = [set() for _ in range(NV)]
for f in faces:
    for a, b in zip(f, f[1:] + f[:1]): nbr[a].add(b); nbr[b].add(a)
def vnormals(P, fs):
    N = np.zeros_like(P)
    for f in fs:
        p = P[list(f)]; n = np.cross(p[2 % len(f)] - p[0], p[3 % len(f)] - p[1]) if len(f) > 3 else np.cross(p[1] - p[0], p[2] - p[0])
        for i in f: N[i] += n
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
NM, NF = vnormals(M, faces), vnormals(F, faces)

# ---- regions ----
z, x, y = M[:, 2], M[:, 0], M[:, 1]
ax = np.abs(x)
armw = sum(W[:, B[f"{b}_{s}"]] for b in ("uarm", "larm", "hand", "fing1", "fing2", "thumb") for s in "lr")
handw = sum(W[:, B[f"{b}_{s}"]] for b in ("hand", "fing1", "fing2", "thumb") for s in "lr")
headw = W[:, B["head"]] + W[:, B["neck"]]
sh, el = np.array(J["uarm_l"]), np.array(J["larm_l"])
P1 = np.c_[ax, y, z]
tu = ((P1 - sh) @ (el - sh)) / ((el - sh) @ (el - sh))          # 0 shoulder .. 1 elbow
isarm = ((armw > .5) | ((ax > .2) & (z < 1.33))) & (z > .62)
torso = (~isarm) & (z > .80)
neckcut = np.interp(y, [-.10, -.04, .02, .08], [1.392, 1.42, 1.445, 1.452])
shirt_v = (torso & (z > .835) & (z < neckcut + .028)) | (isarm & (tu < 1.02) & (tu > -1))
leg = (~isarm) & (z < .98)
shorts_v = leg & (z > .505) & (handw < .1)
foot_v = (~isarm) & (z < .105)

ring = lambda sel, n: sel if n == 0 else ring(sel | np.array([any(sel[j] for j in nbr[i]) for i in range(NV)]), n - 1)
def erode(sel, n):
    return ~ring(~sel, n)

def smooth(P, idx, it, lam=.5, pin=None):
    P = P.copy(); S = set(idx.tolist()); nb = [np.array([j for j in nbr[i] if j in S]) for i in idx]
    for _ in range(it):
        Q = P.copy()
        for i, n in zip(idx, nb):
            if len(n) < 2: continue
            lamb = lam if len(n) >= 4 else lam * .6
            Q[i] = P[i] * (1 - lamb) + P[n].mean(0) * lamb
        P = Q
    return P

def garment(sel, body, N, it, off, drape):
    idx = np.nonzero(sel)[0]
    P = smooth(body, idx, it)
    d = ((P - body) * N).sum(1)
    P[idx] += N[idx] * np.maximum(0, off - d[idx])[:, None]
    P = drape(P, idx, body); return smooth(P, idx, 2, .4)

def drape_shirt(P, idx, body):
    # A jersey hangs from the chest: below it no radius may be much under the one above.
    t = [i for i in idx if not isarm[i] and z[i] < 1.30]
    c = np.array([0, P[t][:, 1].mean()])
    ang = lambda q: np.arctan2(q[:, 0] - c[0], q[:, 1] - c[1])
    a = ang(P[t]); r = np.hypot(P[t][:, 0] - c[0], P[t][:, 1] - c[1]); zz = z[t]
    K = 36; bins = ((a + math.pi) / (2 * math.pi) * K).astype(int) % K
    chest = np.array([r[(bins == k) & (zz > 1.12)].max() if ((bins == k) & (zz > 1.12)).any() else 0 for k in range(K)])
    chest = (chest + np.roll(chest, 1) + np.roll(chest, -1)) / 3
    for k, i in enumerate(t):
        f = np.clip((1.24 - zz[k]) / .3, 0, 1); want = chest[bins[k]] * (.97 + .03 * f)
        rr = max(r[k], r[k] + (want - r[k]) * min(1, f * 1.6)) + .012 * f
        s = rr / max(r[k], 1e-6); P[i, 0] = c[0] + (P[i, 0] - c[0]) * s; P[i, 1] = c[1] + (P[i, 1] - c[1]) * s
    for i in idx:                                                   # sleeves open toward the hem
        if isarm[i] and tu[i] > 0:
            sg = math.copysign(1, x[i]); axis = (sh + (el - sh) * tu[i]) * [sg, 1, 1]; v = P[i] - axis; P[i] = axis + v * (1 + .10 * min(1, tu[i] / .6))
    return P
def drape_shorts(P, idx, body):
    for i in idx:
        if z[i] < .84:
            s = math.copysign(1, x[i]); k = (z[i] - .485) / (.905 - .485); axis = np.array([s * (.134 + (.098 - .134) * k), .01 * (1 - k), z[i]])
            v = P[i] - axis; v[2] = 0; f = np.clip((.84 - z[i]) / .26, 0, 1); r = np.linalg.norm(v); P[i] = P[i] + v * (max(1, (.098 + .014 * f) / max(r, 1e-6)) - 1) * f
            if s * P[i, 0] < .004: P[i, 0] = s * .004
    return P
R_SKIN, R_SHIRT, R_SHORTS, R_BOOT, R_EYE, R_HAIR = 0, 1, 2, 3, 4, 5
parts = {}
def add(name, sel, region, PM, PF, w=None, ref=None):
    """Faces wholly inside `sel`, reindexed."""
    fs = [f for f in faces if all(sel[i] for i in f)]; used = sorted({i for f in fs for i in f}); mp = {o: n for n, o in enumerate(used)}
    fs = [tuple(mp[i] for i in f) for f in fs]; u = np.array(used)
    parts[name] = dict(M=PM[u], F=PF[u], W=(W if w is None else w)[u], f=fs, region=np.full(len(u), region), ref=(M if ref is None else ref)[u])

def shoes():
    # A trainer lofted round the measured foot. Sections run heel to toe; each is a flat-soled superellipse.
    S, K = 22, 24; P, fs, Wt = {}, [], []
    for key, A in (("M", M), ("F", F)):
        out = []
        for sg in (1, -1):
            sel = foot_v & (x * sg > 0) & (z < .075); Q = A[sel] * [sg, 1, 1]; d = np.array(J["toe_l"]) - np.array(J["foot_l"]); d[2] = 0; d /= np.linalg.norm(d); n = np.array([-d[1], d[0], 0])
            u, v = Q @ d, Q @ n; u0, u1 = u.min() - .010, u.max() + .012
            for i in range(S):
                t = i / (S - 1); tt = .5 - .5 * math.cos(math.pi * t); uu = u0 + (u1 - u0) * tt; near = np.abs(u - np.clip(uu, u0 + .024, u1 - .040)) < .018
                lo, hi = v[near].min() - .0065, v[near].max() + .0065
                end = math.sqrt(max(0, 1 - max(0, (tt - .80) / .20) ** 2.3)) * math.sqrt(max(0, 1 - max(0, (.11 - tt) / .11) ** 2.4)); end = max(end, .02)
                c, w = (lo + hi) / 2, (hi - lo) / 2 * end
                top = np.interp(tt, [0, .06, .16, .34, .46, .60, .78, .92, 1], [.060, .078, .080, .086, .082, .066, .049, .040, .024])
                spring = .012 * max(0, (tt - .80) / .20) ** 2 + .004 * max(0, (.08 - tt) / .08)
                for j in range(K):
                    a = 2 * math.pi * j / K; ca, sa = math.cos(a), math.sin(a); e = .62 if sa < 0 else .86
                    cx = math.copysign(abs(ca) ** e, ca); cz = math.copysign(abs(sa) ** (.45 if sa < 0 else .92), sa)
                    base, mid = -.016 + spring, .010 + spring; hgt = mid + cz * (top - mid) * (end ** .35) if sa >= 0 else mid + cz * (mid - base)
                    flare = 1.05 if sa < .12 else 1 - .26 * max(0, sa) ** 2
                    q = d * uu + n * (c + w * cx * flare); out.append(np.array([q[0] * sg, q[1], hgt]))
        P[key] = np.array(out)
    for e in range(2):
        o = e * S * K
        for i in range(S - 1):
            for j in range(K):
                f = (o + i * K + j, o + i * K + (j + 1) % K, o + (i + 1) * K + (j + 1) % K, o + (i + 1) * K + j); fs.append(f if e == 0 else f[::-1])
    w = np.zeros((2 * S * K, len(ORDER)))
    for i, p in enumerate(P["M"]):
        s = "l" if p[0] > 0 else "r"; t = np.clip((-.070 - p[1]) / .030, 0, 1); w[i, B[f"toe_{s}"]] = t; w[i, B[f"foot_{s}"]] = 1 - t
    n = vnormals(P["M"], fs); c = P["M"][:S * K].mean(0)
    if ((P["M"][:S * K] - c) * n[:S * K]).sum() < 0: fs = [f[::-1] for f in fs]
    parts["boots"] = dict(M=P["M"], F=P["F"], W=w, f=fs, region=np.full(len(w), R_BOOT), ref=P["M"])

sM, sF = (garment(shirt_v, A, N, 14, .012, drape_shirt) for A, N in ((M, NM), (F, NF)))
hM, hF = (garment(shorts_v, A, N, 10, .014, drape_shorts) for A, N in ((M, NM), (F, NF)))
Wb = W.copy(); 
sock = (~isarm) & (z < .27) & (z > .06)
skM, skF = M + NM * (.0035 * sock)[:, None], F + NF * (.0035 * sock)[:, None]
hidden = erode(shirt_v & ~(isarm & (tu > .72)) & (z < neckcut - .012), 1) | erode(shorts_v & ~(z < .60), 1) | (foot_v & (z < .062))
add("body", ~hidden, R_SKIN, skM, skF)
# The shirt rides on the trunk and lets the hips swing under it: its hem takes less thigh than the skin does.
Ws = W.copy()
for s in "lr":
    k = B[f"thigh_{s}"]; Ws[:, B["pelvis"]] += Ws[:, k] * .55; Ws[:, k] *= .45
add("shirt", shirt_v, R_SHIRT, sM, sF, Ws, sM); add("shorts", shorts_v, R_SHORTS, hM, hF, None, hM); shoes()

# ---- eyes ----
def eyes():
    P, fs, Wt = [], [], []
    for A in (M, F):
        out = []
        for s in (1, -1):
            d = np.abs(A[:, 0] - s * .033) + 0; band = (ax > .018) & (ax < .048) & (z > 1.558) & (z < 1.588) & (y < -.08) & (x * s > 0)
            c = A[band].mean(0); c[1] = A[band][:, 1].min() + .0170
            for i in range(9):
                t = math.pi * i / 8
                for j in range(12):
                    a = 2 * math.pi * j / 12; out.append(c + .0125 * np.array([math.sin(t) * math.cos(a), -math.cos(t), math.sin(t) * math.sin(a)]))
        P.append(np.array(out))
    for e in range(2):
        for i in range(8):
            for j in range(12): o = e * 108; fs.append((o + i * 12 + j, o + i * 12 + (j + 1) % 12, o + (i + 1) * 12 + (j + 1) % 12, o + (i + 1) * 12 + j))
    w = np.zeros((216, len(ORDER))); w[:, B["head"]] = 1
    parts["eyes"] = dict(M=P[0], F=P[1], W=w, f=fs, region=np.full(216, R_EYE), ref=P[0])
eyes()

# ---- hair ----
hl = np.interp(y, [-.165, -.13, -.105, -.09, -.07, -.04, -.022, .01, .05], [1.640, 1.632, 1.612, 1.598, 1.602, 1.598, 1.550, 1.505, 1.492])
# Two rings wider than the hairline: the shader trims it back to a soft edge.
scalp = ring((z > hl) & (headw > .5), 2) & (ax < .083)
def cap(off, it=3, wob=0., f=30):
    e = np.zeros(NV); cur = scalp.copy()
    for k in range(1, 7): inner = erode(scalp, k); e[inner] = max(0, k - 1) / 5
    out = []
    for A, N in ((M, NM), (F, NF)):
        P = smooth(A, np.nonzero(scalp)[0], it, .35)
        n = np.array([noise.noise(Vector((q * f).tolist())) for q in M]) if wob else 0
        d = np.array([off(q) for q in M]) if callable(off) else off
        out.append(P + N * (.0015 + (d * (1 + wob * n)) * np.minimum(1, e * 1.15))[:, None])
    return out
def tube(path, r0, r1, n=7, blunt=False):
    P, fs = [], []
    for k, p in enumerate(path):
        t = k / (len(path) - 1); d = np.array(path[min(k + 1, len(path) - 1)]) - np.array(path[max(k - 1, 0)]); d /= np.linalg.norm(d)
        a = np.cross(d, [1, 0, 0]) if abs(d[0]) < .9 else np.cross(d, [0, 1, 0]); a /= np.linalg.norm(a); b = np.cross(d, a)
        r = r0 + (r1 - r0) * t; r *= math.sin(min(1, t * 6 + .25) * math.pi / 2) * math.sin(min(1, (1 - t) * (14 if blunt else 4) + (.5 if blunt else .12)) * math.pi / 2)
        for j in range(n): q = 2 * math.pi * j / n; P.append(np.array(p) + r * (a * math.cos(q) + b * math.sin(q)))
    for k in range(len(path) - 1):
        for j in range(n): fs.append((k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j))
    return np.array(P), fs
topF = carry((0, -.05, 1.67)) - np.array((0, -.05, 1.67)); backF = carry((0, .045, 1.58)) - np.array((0, .045, 1.58))
def hair(name, caps, tubes=()):
    add(name, scalp, R_HAIR, *caps); p = parts[name]
    for path, r0, r1, neckmix in tubes:
        P, fs = tube(path, r0, r1, blunt=name == "hair7"); n0 = len(p["M"]); w = np.zeros((len(P), len(ORDER)))
        drop = np.clip((1.52 - P[:, 2]) / .12, 0, 1) * neckmix; w[:, B["head"]] = 1 - drop; w[:, B["spine3"]] = drop
        p["M"] = np.r_[p["M"], P]; p["F"] = np.r_[p["F"], P + backF]; p["W"] = np.r_[p["W"], w]; p["f"] += [tuple(i + n0 for i in f) for f in fs]
        p["region"] = np.r_[p["region"], np.full(len(P), R_HAIR)]; p["ref"] = np.r_[p["ref"], P + np.array((0, .3, 0))]   # set back, out of reach of the hairline trim
sph = lambda c, r: ([(c[0], c[1], c[2] - r + 2 * r * k / 6) for k in range(7)], r * 1.02, r * 1.02, 0)
crown = lambda q: .5 + .5 * np.clip((q[2] - 1.60) / .07, 0, 1)
hair("hair0", cap(.004, 1))                                                           # buzz
hair("hair1", cap(lambda q: .006 + .016 * np.clip((q[2] - 1.60) / .06, 0, 1), 2, .35, 60))   # short, faded sides
hair("hair2", cap(lambda q: .012 + .026 * np.clip((q[2] - 1.61) / .05, 0, 1) * np.clip((-q[1] + .06) / .16, .3, 1), 2, .45, 45))   # swept top
hair("hair3", cap(lambda q: .040 * crown(q), 8, .22, 80))                              # afro
hair("hair4", cap(.009, 2, .15, 40), [sph((0, .055, 1.655), .034)])                    # bun
pony = [(0, .035, 1.635), (0, .072, 1.63), (0, .098, 1.60), (0, .108, 1.55), (0, .108, 1.49), (0, .102, 1.43), (0, .098, 1.38)]
hair("hair5", cap(.010, 2, .15, 40), [(pony, .024, .012, .35)])                        # ponytail
braids = []
for k in range(33):                                                                      # an inner layer to close the neck, an outer one with uneven ends
    inner = k < 14; n, i = (14, k) if inner else (19, k - 14)
    a = (i / (n - 1) - .5) * (2.5 if inner else 2.7); c, s = math.cos(a), math.sin(a); o = -.007 if inner else .003; e = .018 * math.sin(k * 2.4) + (.01 if inner else 0)
    braids.append(([(s * .072, -.05 + c * .078, 1.60), (s * (.090 + o), -.05 + c * (.098 + o), 1.57), (s * (.094 + o), -.048 + c * (.104 + o), 1.52), (s * (.092 + o), -.044 + c * (.106 + o), 1.47), (s * (.092 + o), -.04 + c * (.106 + o), 1.43 + e)], .0125, .0095, .6))
hair("hair6", cap(.012, 2, .5, 110), braids)                                           # locs
bob = []
for k in range(26):
    a = (k / 25 - .5) * 3.3; c, s = math.cos(a), math.sin(a)
    bob.append(([(s * .062, -.055 + c * .068, 1.625), (s * .084, -.055 + c * .092, 1.59), (s * .090, -.052 + c * .098, 1.55), (s * .087, -.05 + c * .095, 1.512 + .006 * math.sin(k * 2.4))], .017, .0165, .15))
hair("hair7", cap(.013, 2, .2, 40), bob)                                               # bob
print({k: len(v["M"]) for k, v in parts.items()})

# ---- join, LODs, pack ----
conv = lambda P: np.c_[P[:, 0], P[:, 2], -P[:, 1]]                                      # Blender z-up, facing -y -> y-up, facing +z
def tris(fs): return np.array([t for f in fs for t in ([(f[0], f[1], f[2]), (f[0], f[2], f[3])] if len(f) == 4 else [f])], np.int64)
def join(names):
    o = 0; out = dict(M=[], F=[], NM=[], NF=[], W=[], region=[], t=[], ref=[])
    for n in names:
        p = parts[n]
        for k in ("M", "F", "W", "region", "ref"): out[k].append(p[k])
        out["NM"].append(vnormals(p["M"], p["f"])); out["NF"].append(vnormals(p["F"], p["f"])); out["t"].append(tris(p["f"]) + o); o += len(p["M"])
    return {k: np.concatenate(v) for k, v in out.items()}
def lod(m, ratio):
    d = bpy.data.meshes.new("l"); d.from_pydata(m["M"].tolist(), [], m["t"].tolist()); d.update(); o = bpy.data.objects.new("l", d); sc.collection.objects.link(o)
    mo = o.modifiers.new("d", "DECIMATE"); mo.ratio = ratio
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); q = ev.to_mesh(); q.calc_loop_triangles()
    P = coords(q); t = np.array([tuple(l.vertices) for l in q.loop_triangles])
    # Every surviving vertex takes the nearest original's skinning, region and female delta. Region first, so a hem never inherits skin.
    kd = KDTree(len(m["M"])); [kd.insert(v, i) for i, v in enumerate(m["M"])]; kd.balance()
    i = np.array([kd.find(v)[1] for v in P]); r = {k: m[k][i] for k in ("NM", "NF", "W", "region", "ref")}
    r["ref"] = r["ref"] + P - m["M"][i]; r["M"] = P; r["F"] = P + m["F"][i] - m["M"][i]; r["t"] = t; return r
HAIRS = [f"hair{i}" for i in range(8)]
full = join(["body", "eyes", "shirt", "shorts", "boots"])
light = {k: v for k, v in full.items()}
meshes = {"athlete": full, "athlete1": lod(join(["body", "shirt", "shorts", "boots"]), .24), "athlete2": lod(join(["body", "shirt", "shorts", "boots"]), .045)}
for h in HAIRS: meshes[h] = join([h]); meshes[h + "_1"] = lod(meshes[h], .3)

blob = bytearray(); head = {"bones": ORDER, "parent": [ORDER.index(PARENT[b]) if PARENT[b] else -1 for b in ORDER], "jointsM": conv(JM).round(5).tolist(), "jointsF": conv(JF).round(5).tolist(), "meshes": {}, "clips": {}}
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return [o, int(a.size)]
for n, m in meshes.items():
    top = np.argsort(-m["W"], axis=1)[:, :4]; w = np.take_along_axis(m["W"], top, 1); w /= w.sum(1, keepdims=True)
    q = np.round(w * 255).astype(int); q[:, 0] += 255 - q.sum(1)
    n8 = lambda N: np.c_[np.round(conv(N) * 127), np.zeros(len(N))].astype(np.int8)
    head["meshes"][n] = {"verts": len(m["M"]), "pos": put(conv(m["M"]).astype(np.float32)), "delta": put(conv(m["F"] - m["M"]).astype(np.float32)), "ref": put(conv(m["ref"]).astype(np.float32)),
        "nm": put(n8(m["NM"])), "nf": put(n8(m["NF"])), "si": put(top.astype(np.uint8)), "sw": put(q.astype(np.uint8)), "region": put(m["region"].astype(np.uint8)), "index": put(m["t"].astype(np.uint16).ravel())}
    print(n, len(m["M"]), len(m["t"]))

# ---- clips ----
SRC = {"pelvis": "pelvis", "spine1": "spine_01", "spine2": "spine_02", "spine3": "spine_03", "neck": "neck_01", "head": "Head"}
for s in "lr":
    for a, b in (("clav", "clavicle"), ("uarm", "upperarm"), ("larm", "lowerarm"), ("hand", "hand"), ("fing1", "middle_01"), ("fing2", "middle_02"), ("thumb", "thumb_02"), ("thigh", "thigh"), ("calf", "calf"), ("foot", "foot"), ("toe", "ball")): SRC[f"{a}_{s}"] = f"{b}_{s}"
WANT = [(UAL1, ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Crouch_Idle_Loop", "Sitting_Idle_Loop", "Sitting_Talking_Loop", "Idle_Talking_Loop", "Dance_Loop", "Jump_Start", "Jump_Loop", "Jump_Land", "PickUp_Table", "Hit_Chest"]),
        (UAL2, ["OverhandThrow", "Yes", "Idle_FoldArms_Loop", "Idle_No_Loop", "Chest_Open", "Idle_Rail_Loop", "Idle_Rail_Call"])]
for path, names in WANT:
    before = set(bpy.data.actions); objs = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path)
    rig = next(o for o in bpy.data.objects if o not in objs and o.type == "ARMATURE"); acts = {a.name.split(".")[0]: a for a in bpy.data.actions if a not in before}
    for t in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(t)
    rest = {b: rig.data.bones[SRC[b]].matrix_local.to_quaternion() for b in ORDER}; hip = rig.data.bones["pelvis"].matrix_local.translation.copy(); L = .4 * 2 + .028
    fps = sc.render.fps
    for n in names:
        a = acts[n]; rig.animation_data.action = a
        if hasattr(rig.animation_data, "action_slot") and a.slots: rig.animation_data.action_slot = a.slots[0]
        f0, f1 = a.frame_range; dur = (f1 - f0) / fps; N = max(2, round(dur * 30) + 1); rows = []
        for k in range(N):
            f = f0 + (f1 - f0) * k / (N - 1); sc.frame_set(int(f), subframe=f - int(f)); G = {}
            row = []
            for b in ORDER:
                G[b] = rig.pose.bones[SRC[b]].matrix.to_quaternion() @ rest[b].inverted()
                q = (G[PARENT[b]].inverted() @ G[b]) if PARENT[b] else G[b]; row += [q.x, q.z, -q.y, q.w]
            p = rig.pose.bones["pelvis"].matrix.translation - hip; row += [p.x / hip.z, p.z / hip.z, -p.y / hip.z, 0]; rows.append(row)
        head["clips"][n] = {"dur": dur, "frames": N, "data": put(np.array(rows, np.float32))}
    print("clips", names)
hj = json.dumps(head, separators=(",", ":")).encode(); hj += b" " * (-len(hj) % 4)
open(OUT, "wb").write(struct.pack("<I", len(hj)) + hj + bytes(blob)); print("wrote", OUT, len(hj) + len(blob))
