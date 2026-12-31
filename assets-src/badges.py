"""Fits a lanyard and a visitor badge to each avatar's chest and stores it in the avatar's .bin file.
The strap follows the front of the clothes, and takes its skinning from the nearest body vertex.  Usage: python3 assets-src/badges.py"""
import glob, json, os, struct
import numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'public', 'people')
_c = open(D + '/clips.bin', 'rb').read(); BONES = json.loads(_c[4:4 + struct.unpack('<I', _c[:4])[0]])['bones']
for f in sorted(glob.glob(D + '/*.bin')):
    if f.endswith('clips.bin'): continue
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[:4])[0]; h = json.loads(b[4:4 + n]); A = h['arrays']
    g = lambda k: np.frombuffer(b, A[k][2], A[k][1], 4 + n + A[k][0])
    P = g('hi_p').reshape(-1, 3); J = g('hi_j').reshape(-1, 4); W = g('hi_w').reshape(-1, 4); I = g('hi_i').reshape(-1, 3); pos = g('pos').reshape(-1, 3); H = h['height']
    s, c = [(x[1], x[2]) for x in h['groups']['hi'] if x[0] == 'body'][0]; T = P[I[s // 3:(s + c) // 3]]; ok = (T[:, :, 1].min(1) > H * .55) & (np.abs(T[:, :, 0]).max(1) < H * .14); T = T[ok]
    a, e1, e2 = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]; den = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]; den = np.where(np.abs(den) < 1e-9, 1e-9, den)
    def front(x, y):
        dx, dy = x - a[:, 0], y - a[:, 1]; u = (dx * e2[:, 1] - dy * e2[:, 0]) / den; v = (dy * e1[:, 0] - dx * e1[:, 1]) / den; hit = (u >= -.02) & (v >= -.02) & (u + v <= 1.02); z = a[:, 2] + u * e1[:, 2] + v * e2[:, 2]; z = z[hit]
        return z.max() if len(z) and z.max() > -.03 else None
    top, low = H * .845, H * .685; pts = []
    for t in np.linspace(0, 1, 15):   # one side of the V, neck to sternum
        x = H * .043 * (1 - t) ** .8 + .006 * t; y = top + (low - top) * t; z = front(x, y); zz = front(-x, y); z = max([q for q in (z, zz) if q is not None], default=None); pts.append([x, y, z])
    zs = [p[2] for p in pts]; first = next(z for z in zs if z is not None); zs = [first - .012 if z is None else z for z in zs]
    # The rest of the loop lies on the shoulders and collar: drop a ray onto the clothes all the way round the neck.
    nz = float(pos[BONES.index('Bip01 Neck')][2]); TT = P[I[s // 3:(s + c) // 3]]; TT = TT[(TT[:, :, 1].min(1) > H * .74) & (np.abs(TT[:, :, 0]).max(1) < H * .13)]
    ta, t1, t2 = TT[:, 0], TT[:, 1] - TT[:, 0], TT[:, 2] - TT[:, 0]; td = t1[:, 0] * t2[:, 2] - t1[:, 2] * t2[:, 0]; td = np.where(np.abs(td) < 1e-9, 1e-9, td)
    def topy(x, zq):
        dx, dz = x - ta[:, 0], zq - ta[:, 2]; u = (dx * t2[:, 2] - dz * t2[:, 0]) / td; v = (dz * t1[:, 0] - dx * t1[:, 2]) / td; hit = (u >= -.02) & (v >= -.02) & (u + v <= 1.02); y = (ta[:, 1] + u * t1[:, 1] + v * t2[:, 1])[hit]; return y.max() if len(y) else None
    # A strap under tension bridges hollows: take the upper hull, then smooth it.
    ys = np.array([p[1] for p in pts]); z = np.array(zs); hull = z.copy()
    for i in range(15):
        for l in range(i):
            for r in range(i + 1, 15): k = (i - l) / (r - l); hull[i] = max(hull[i], z[l] * (1 - k) + z[r] * k)
    z = np.convolve(np.pad(hull, 1, 'edge'), [.25, .5, .25], 'valid'); z = np.maximum(z, hull) + .007
    V, N, U, Q = [], [], [], []
    def add(v, nn, uv): V.append(v); N.append(nn); U.append(uv); return len(V) - 1
    for sx in (1, -1):
        prev = None
        for i, p in enumerate(pts):
            w = .0062; d = np.array([-(1), 0.]); l = add([sx * p[0] - w, p[1], z[i]], [0, .15, .99], [.02, i / 14]); r = add([sx * p[0] + w, p[1], z[i]], [0, .15, .99], [.10, i / 14])
            if prev: Q += [(prev[0], l, r), (prev[0], r, prev[1])]
            prev = (l, r)
        loop = []; fx, fy, fz = pts[0][0], pts[0][1], z[0]
        for t in np.linspace(.12, 1, 10):
            ang = np.radians(38 + 84 * t); x = max(H * .049 * np.sin(ang), 0); zq = nz + (H * .052) * np.cos(ang); loop.append([x, topy(x, zq), zq])
        known = [q[1] for q in loop if q[1] is not None] or [top + .01]
        for q in loop: q[1] = q[1] if q[1] is not None else max(known)
        yy = np.array([fy] + [q[1] for q in loop]); yy = np.minimum(yy, top + H * .045); yy = np.convolve(np.pad(yy, 1, 'edge'), [.25, .5, .25], 'valid') + .006; yy[-2:] -= [.012, .04]  # slips under the collar
        prev = None; ring = [[fx, fy, fz]] + [[q[0], yy[i + 1], q[2]] for i, q in enumerate(loop)]
        for i, q in enumerate(ring):
            o = np.array([q[0], 0, q[2] - nz]); o = o / (np.linalg.norm(o) or 1); w = .0062; blend = min(1, i / 2); wide = np.array([1 - blend, 0, 0]) + blend * (o * .75 + np.array([0, -.55, 0])); wide /= np.linalg.norm(wide); n_ = [o[0] * sx * .5, .8, o[2] * .5]
            l = add([sx * (q[0] - wide[0] * w), q[1] - wide[1] * w, q[2] - wide[2] * w], n_, [.02, .5]); r = add([sx * (q[0] + wide[0] * w), q[1] + wide[1] * w, q[2] + wide[2] * w], n_, [.1, .5])
            if prev: Q += [(prev[0], prev[1], r), (prev[0], r, l)]
            prev = (l, r)
    w, hh, y1 = .043, .118, low - .012; zc = max([q for q in (front(x, y) for x in (-.03, 0, .03) for y in (y1, y1 - .06, y1 - .118)) if q is not None] + [z[-1] - .007]) + .010
    q = [add([-w, y1, zc], [0, .05, 1], [.15, 1]), add([w, y1, zc], [0, .05, 1], [1, 1]), add([w, y1 - hh, zc], [0, .05, 1], [1, 0]), add([-w, y1 - hh, zc], [0, .05, 1], [.15, 0])]; Q += [(q[0], q[3], q[2]), (q[0], q[2], q[1])]
    q = [add([-.008, low + .006, zc], [0, 0, 1], [.02, .5]), add([.008, low + .006, zc], [0, 0, 1], [.1, .5]), add([.008, y1 - .004, zc + .002], [0, 0, 1], [.1, .55]), add([-.008, y1 - .004, zc + .002], [0, 0, 1], [.02, .55])]; Q += [(q[0], q[3], q[2]), (q[0], q[2], q[1])]
    V = np.array(V, np.float32); body = np.unique(I[s // 3:(s + c) // 3]); near = [body[np.argmin(((P[body] - v) ** 2).sum(1))] for v in V]; card = body[np.argmin(((P[body] - [0, y1 - .05, zc]) ** 2).sum(1))]
    for i in range(len(V)):
        if i >= len(V) - 8: near[i] = card
    out = {k: g(k) for k in A if not k.startswith('badge_')}; out.update(badge_p=V, badge_n=np.clip(np.array(N) * 127, -127, 127).astype(np.int8), badge_u=np.array(U, np.float32), badge_j=J[near].copy(), badge_w=W[near].copy(), badge_i=np.array(Q, np.uint16))
    hd = {k: v for k, v in h.items() if k != 'arrays'}; hd['arrays'] = {}; blob = b''
    for k, x in out.items(): blob += b'\0' * ((4 - len(blob) % 4) % 4); hd['arrays'][k] = [len(blob), int(x.size), x.dtype.name]; blob += x.tobytes()
    j = json.dumps(hd, separators=(',', ':')).encode(); j += b' ' * ((4 - len(j) % 4) % 4); open(f, 'wb').write(struct.pack('<I', len(j)) + j + blob); print(os.path.basename(f), len(V), round(float(zc), 3), end='; ')
