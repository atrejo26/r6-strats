"""Build the app's map data from an R6 Callout Drill checkout.

Usage: python3 -I tools/import_drill.py <path to r6-callout-drill>

Writes src/data/maps.json and copies each floor's in-game image to
public/maps/<map>_<floor>.webp. Callout positions and outlines are converted to
the in-game image's 0-1 coordinates (the drill keeps outlines in call-sheet
coordinates and maps them with each floor's fit), so the app only ever works in
one coordinate space per floor.

Bomb sites are added afterwards by tools/extract_sites.py; running this script
again keeps the sites already in maps.json.
"""
import json, os, shutil, sys

here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
drill = os.path.abspath(sys.argv[1])
sys.path.insert(0, os.path.join(drill, 'tools'))
import abbrev  # the drill's abbreviation table, for each callout's full name

src = os.path.join(drill, 'src')
data = json.load(open(os.path.join(src, 'callouts.json')))
out_path = os.path.join(here, 'src', 'data', 'maps.json')
old = {}
if os.path.exists(out_path):
    old = {m['id']: m for m in json.load(open(out_path))['maps']}
os.makedirs(os.path.join(here, 'public', 'maps'), exist_ok=True)
os.makedirs(os.path.dirname(out_path), exist_ok=True)


def inside(zone, x, y):
    """Even-odd point in polygon over all rings, as the drill does."""
    ins = False
    for ring in zone:
        j = len(ring) - 1
        for i in range(len(ring)):
            (xi, yi), (xj, yj) = ring[i], ring[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                ins = not ins
            j = i
    return ins


maps = []
for m in data['maps']:
    floors = []
    for f in m['floors']:
        if 'game' not in f or not f.get('fit'):
            print(f"skipping {m['id']} {f['name']}: no in-game view")
            continue
        ax, bx, ay, by = f['fit']
        conv = lambda z: [[[round(ax * x + bx, 4), round(ay * y + by, 4)] for x, y in ring] for ring in z] if z else None
        image = f"maps/{m['id']}_{f['name'].lower()}.webp"
        shutil.copyfile(os.path.join(src, f['game']['image']), os.path.join(here, 'public', image))
        callouts = []
        for c in f['callouts']:
            abbrev.annotate(m['id'], c, f['name'])
            o = {'id': c['id'], 'name': c['name'], 'room': bool(c['room']), 'at': [c['gx'], c['gy']]}
            for k in ('full', 'what', 'note', 'short'):
                if c.get(k):
                    o[k] = c[k]
            if c.get('aliases'):
                o['aliases'] = c['aliases']
            o['zone'] = conv(c.get('zone'))
            if c['room'] and c.get('room_zone'):
                o['roomZone'] = conv(c['room_zone'])
            callouts.append(o)
        # the main room each spot sits in, for "Sandwich in Armory"
        for o in callouts:
            if not o['room']:
                for r in callouts:
                    if r['room'] and r.get('roomZone') and inside(r['roomZone'], *o['at']):
                        o['in'] = r['id']
                        break
        floors.append({'name': f['name'], 'image': image, 'w': f['game']['w'], 'h': f['game']['h'], 'callouts': callouts})
    entry = {'id': m['id'], 'name': m['name'], 'floors': floors}
    if m['id'] in old and old[m['id']].get('sites'):
        entry['sites'] = old[m['id']]['sites']
    maps.append(entry)
    print(f"{m['id']:11s} {len(floors)} floors, {sum(len(f['callouts']) for f in floors)} callouts")

out = {
    'source': {
        'callouts': "Paltry's R6 Map Call Sheets, via R6 Callout Drill",
        'floors': "R6Calls (https://www.r6calls.com), built on Ubisoft's maps",
    },
    'maps': maps,
}
json.dump(out, open(out_path, 'w'), separators=(',', ':'))
print(out_path, os.path.getsize(out_path) // 1024, 'KB')
