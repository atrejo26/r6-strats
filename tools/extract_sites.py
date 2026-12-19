"""Add bomb sites to src/data/maps.json from R6Calls' map SVGs.

Usage: python3 -I tools/extract_sites.py <dir with R6Calls svgs> [--check <dir>]

The SVGs are the ones R6 Callout Drill's tools/r6calls.py downloads
(https://www.r6calls.com/img/maps/<id>.svg). Each floor has a "<n>-bmb" layer
with one "bomb-1A" style group per bomb. This script finds each bomb's centre,
finds where it is on the drill's in-game floor image, and names each site after
the main rooms its two bombs are in.

The floor images already show R6Calls' bomb icons (orange squares), so the
positions come from the images themselves: the orange squares are found on each
floor, and one scale and offset per map is fitted that carries the SVG's bomb
positions onto them (R6Calls' files change over time, so redoing the drill's
crop arithmetic on today's SVG can land a little off). Each bomb then takes the
centre of the square it landed on.

Only the bomb positions are taken. The layers are R6Calls' work: ask them before
using more of it.

Writes `sites` into each map of src/data/maps.json and, with --check <dir>,
pictures of every floor with the bombs marked, to compare with the bomb icons
already drawn in the floor images.
"""
import json, math, os, re, sys
import cv2
import numpy as np
from lxml import etree
from PIL import Image, ImageDraw

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
check = args.pop(args.index('--check') + 1) if '--check' in args else None
args = [a for a in args if a != '--check']
svg_dir = args[0]
NS = '{http://www.w3.org/2000/svg}'
R6CALLS = {'bank': 'bank', 'border': 'border', 'chalet': 'chalet', 'clubhouse': 'club', 'villa': 'villa',
           'nighthaven': 'labs', 'fortress': 'fortress', 'kafe': 'kafe', 'lair': 'lair'}
FLOOR_NUMBER = {'Basement': 0, '1F': 1, '2F': 2, '3F': 3}
# Bombs placed by hand, in floor-image pixels, read off the icons drawn in the images
# where the fit can't settle them: the images are older than today's SVGs (Villa's
# sites 3 and 4 are both drawn on 1F; R6Calls now has site 4 in the basement), some
# icons are too faint or small to find (Lair), and Nighthaven 1F has no icons drawn
# (its bombs keep the fitted position).
MANUAL = {
    'villa': {'1A': ('2F', 169, 733), '1B': ('2F', 320, 726), '2A': ('2F', 407, 357), '2B': ('2F', 299, 392),
              '3A': ('1F', 204, 507), '3B': ('1F', 109, 697), '4A': ('1F', 419, 241), '4B': ('1F', 416, 338)},
    'lair': {'1A': ('2F', 434, 330), '1B': ('2F', 788, 336), '2A': ('1F', 767, 247), '2B': ('1F', 621, 376),
             '3A': ('1F', 214, 349), '3B': ('1F', 321, 560), '4A': ('Basement', 403, 458), '4B': ('Basement', 256, 458)},
    'kafe': {'1B': ('3F', 590, 184)},
}

data_path = os.path.join(here, 'src', 'data', 'maps.json')
data = json.load(open(data_path))


def mul(a, b):
    """3x2 affine matrices as (a, b, c, d, e, f), SVG order: a*b applies b first."""
    return (a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
            a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
            a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5])


def parse_transform(t):
    m = (1, 0, 0, 1, 0, 0)
    for name, nums in re.findall(r'(\w+)\s*\(([^)]*)\)', t or ''):
        v = [float(x) for x in re.findall(r'-?[\d.]+(?:e-?\d+)?', nums)]
        if name == 'matrix':
            n = tuple(v)
        elif name == 'translate':
            n = (1, 0, 0, 1, v[0], v[1] if len(v) > 1 else 0)
        elif name == 'scale':
            n = (v[0], 0, 0, v[1] if len(v) > 1 else v[0], 0, 0)
        elif name == 'rotate':
            a = math.radians(v[0])
            n = (math.cos(a), math.sin(a), -math.sin(a), math.cos(a), 0, 0)
            if len(v) == 3:
                n = mul(mul((1, 0, 0, 1, v[1], v[2]), n), (1, 0, 0, 1, -v[1], -v[2]))
        else:
            raise ValueError(f'unsupported transform {name}')
        m = mul(m, n)
    return m


def ctm(el):
    """The element's transform to the root's user space (its own transform included)."""
    chain = []
    while el is not None:
        chain.append(el)
        el = el.getparent()
    m = (1, 0, 0, 1, 0, 0)
    for e in reversed(chain[:-1]):  # the root <svg> itself has no transform
        m = mul(m, parse_transform(e.get('transform')))
    return m


def apply(m, x, y):
    return m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]


def icons(path):
    """Centres of the orange bomb icons drawn on a floor image, in pixels."""
    im = np.asarray(Image.open(path).convert('RGB')).astype(int)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    mask = ((r > 200) & (g > 85) & (g < 175) & (b < 80)).astype(np.uint8)
    n, _, stats, _ = cv2.connectedComponentsWithStats(cv2.dilate(mask, np.ones((3, 3), np.uint8)))
    out = []
    for x, y, w, h, area in stats[1:]:
        if not (9 <= h <= 64 and area >= 0.5 * w * h):
            continue
        if 0.75 <= w / h <= 1.33:
            out.append((x + w / 2, y + h / 2))
        elif 1.7 <= w / h <= 2.4:  # two icons side by side (Kafe 2F's 2B and 3A)
            out += [(x + w / 4, y + h / 2), (x + 3 * w / 4, y + h / 2)]
    return out


def match(svg_pts, img_pts, sc, tx, ty, tol):
    """Each bomb paired with the nearest icon on its floor that no closer bomb took."""
    pairs, err = [], 0.0
    for fl, ps in svg_pts.items():
        cands = [(math.hypot(sc * u + tx - c[0], sc * v + ty - c[1]), i, k)
                 for i, (_, (u, v)) in enumerate(ps) for k, c in enumerate(img_pts.get(fl, []))]
        used_b, used_i = set(), set()
        for d, i, k in sorted(cands):
            if d < tol and i not in used_b and k not in used_i:
                used_b.add(i); used_i.add(k); err += d
                pairs.append((fl, ps[i][0], ps[i][1], img_pts[fl][k]))
    return pairs, err


def fit(svg_pts, img_pts, tol):
    """Uniform scale s and offset t with img = s * svg + t. Every pair of bombs on a
    floor is tried against every pair of icons on that floor; the hypothesis that puts
    the most bombs on their own icon wins, then a least-squares fit on those matches."""
    best = (0, math.inf, None)
    for floor, pts in svg_pts.items():
        cands = img_pts.get(floor, [])
        for i in range(len(pts)):
            for j in range(i + 1, len(pts)):
                (u0, v0), (u1, v1) = pts[i][1], pts[j][1]
                du = math.hypot(u1 - u0, v1 - v0)
                for p in cands:
                    for q in cands:
                        if p is q:
                            continue
                        sc = math.hypot(q[0] - p[0], q[1] - p[1]) / du
                        if not 0.5 <= sc <= 20:
                            continue
                        tx, ty = p[0] - sc * u0, p[1] - sc * v0
                        pairs, err = match(svg_pts, img_pts, sc, tx, ty, tol)
                        if (len(pairs), -err) > (best[0], -best[1]):
                            best = (len(pairs), err, (sc, tx, ty))
    if not best[2]:
        raise SystemExit('no bomb icons found to fit to')
    pairs, _ = match(svg_pts, img_pts, *best[2], tol)
    A = np.array([[u, 1, 0] for _, _, (u, v), _ in pairs] + [[v, 0, 1] for _, _, (u, v), _ in pairs], float)
    B = np.array([c[0] for *_, c in pairs] + [c[1] for *_, c in pairs], float)
    return tuple(np.linalg.lstsq(A, B, rcond=None)[0]), pairs


def edge_gap(zone, x, y):
    best = math.inf
    for ring in zone or []:
        for i in range(len(ring)):
            (ax, ay), (bx, by) = ring[i - 1], ring[i]
            dx, dy = bx - ax, by - ay
            t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / ((dx * dx + dy * dy) or 1)))
            best = min(best, math.hypot(ax + t * dx - x, ay + t * dy - y))
    return best


def inside(zone, x, y):
    ins = False
    for ring in zone or []:
        j = len(ring) - 1
        for i in range(len(ring)):
            (xi, yi), (xj, yj) = ring[i], ring[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                ins = not ins
            j = i
    return ins


def room_at(floor, x, y):
    """The main room a point is in, else the callout whose area holds it, else the nearest."""
    for c in floor['callouts']:
        if c['room'] and inside(c.get('roomZone') or c['zone'], x, y):
            return c, 'in'
    for c in floor['callouts']:
        if inside(c['zone'], x, y):
            byid = {o['id']: o for o in floor['callouts']}
            return (byid.get(c.get('in')) or c), 'in'
    rooms = [c for c in floor['callouts'] if c['room']]
    near = min(rooms, key=lambda c: edge_gap(c.get('roomZone') or c['zone'], x, y))
    return near, 'near'


for m in data['maps']:
    path = os.path.join(svg_dir, R6CALLS[m['id']] + '.svg')
    root = etree.parse(path, etree.XMLParser(huge_tree=True)).getroot()
    floors = {FLOOR_NUMBER[f['name']]: f for f in m['floors']}
    svg_pts, img_pts = {}, {}
    for f in m['floors']:
        img_pts[f['name']] = icons(os.path.join(here, 'public', f['image']))
    for layer in root.iter(NS + 'g'):
        mo = re.fullmatch(r'(-?\d+)-bmb', layer.get('id') or '')
        if not mo or int(mo[1]) not in floors:
            continue
        f = floors[int(mo[1])]
        for g in layer.iter(NS + 'g'):
            gm = re.fullmatch(r'bomb-(\d)([AB])', g.get('id') or '')
            if not gm:
                continue
            r = g.find(NS + 'rect')
            cx = float(r.get('x') or 0) + float(r.get('width')) / 2
            cy = float(r.get('y') or 0) + float(r.get('height')) / 2
            svg_pts.setdefault(f['name'], []).append((gm[1] + gm[2], apply(ctm(r), cx, cy)))
    w = m['floors'][0]['w']
    (sc, tx, ty), pairs = fit(svg_pts, img_pts, tol=0.012 * w)
    total = sum(len(v) for v in svg_pts.values())
    print(f"{m['id']:11s} {len(pairs)}/{total} bombs on an icon; scale {sc:.3f}")
    # The images are the truth for where a bomb is drawn, and on which floor: give each
    # bomb the nearest unclaimed icon, preferring its own floor (R6Calls has since moved
    # a few bombs between floors, so an icon on another floor may be the one drawn).
    tol = 0.04 * w
    cands = []
    for fname, ps in svg_pts.items():
        for label, (u, v) in ps:
            x, y = sc * u + tx, sc * v + ty
            for f in m['floors']:
                for c in img_pts[f['name']]:
                    d = math.hypot(x - c[0], y - c[1]) + (0 if f['name'] == fname else 0.5 * tol)
                    if d < tol:
                        cands.append((d, label, f['name'], c))
    taken, placed = set(), {}
    for d, label, fname, c in sorted(cands):
        if label not in placed and (fname, c) not in taken:
            taken.add((fname, c)); placed[label] = (fname, c)
    for label, (fname, x, y) in MANUAL.get(m['id'], {}).items():
        near = [c for c in img_pts[fname] if math.hypot(c[0] - x, c[1] - y) < 12]
        placed[label] = (fname, near[0] if near else (x, y))
    bombs = {}  # site number -> {A/B: (floor, x, y)}
    for fname, ps in svg_pts.items():
        for label, (u, v) in ps:
            if label in MANUAL.get(m['id'], {}):
                fname2, (x, y) = placed[label]
            elif label in placed:
                fname2, (x, y) = placed[label]
                if fname2 != fname:
                    print(f"  {m['id']} {label}: drawn on {fname2} in the image, on {fname} in today's SVG")
            else:
                fname2, x, y = fname, sc * u + tx, sc * v + ty
                print(f"  {m['id']} {label}: no icon in the image, using the fitted position")
            f = next(f for f in m['floors'] if f['name'] == fname2)
            bombs.setdefault(label[0], {})[label[1]] = (f, round(x / f['w'], 4), round(y / f['h'], 4))

    sites = []
    for num in sorted(bombs):
        pair = bombs[num]
        if set(pair) != {'A', 'B'} or pair['A'][0] is not pair['B'][0]:
            print(f"  {m['id']} site {num}: bombs not on one floor, skipped")
            continue
        f = pair['A'][0]
        site = {'id': num, 'floor': f['name'], 'bombs': []}
        names = []
        for letter in 'AB':
            _, x, y = pair[letter]
            c, how = room_at(f, x, y)
            site['bombs'].append({'label': num + letter, 'at': [x, y], 'callout': c['id']})
            names.append(c.get('full') or c['name'])
            if how == 'near':
                print(f"  {m['id']} {num}{letter}: in no outlined area, nearest is {c['name']}")
        site['name'] = ' / '.join(names)
        sites.append(site)
    m['sites'] = sites
    print(f"{m['id']:11s} " + '; '.join(f"{s['floor']} {s['name']}" for s in sites))

    if check:
        os.makedirs(check, exist_ok=True)
        for f in m['floors']:
            im = Image.open(os.path.join(here, 'public', f['image'])).convert('RGB')
            d = ImageDraw.Draw(im)
            for s in sites:
                if s['floor'] != f['name']:
                    continue
                for b in s['bombs']:
                    x, y = b['at'][0] * im.width, b['at'][1] * im.height
                    d.ellipse((x - 16, y - 16, x + 16, y + 16), outline=(0, 255, 255), width=4)
                    d.text((x + 18, y - 10), b['label'] + ' ' + s['name'], fill=(0, 255, 255), font_size=20)
            im.save(os.path.join(check, f"{m['id']}_{f['name'].lower()}.png"))

json.dump(data, open(data_path, 'w'), separators=(',', ':'))
