"""Xiaomi S20 map support. No device commands."""

import base64, hashlib, zlib, binascii
from vacuum_map_parser_ijai.aes_decryptor import aes_encrypt, aes_decrypt
from vacuum_map_parser_ijai.RobotMap_pb2 import RobotMap

MODEL = "xiaomi.vacuum.d106gl"


def unpack(raw, serial, owner, did, mac):
    seed = aes_encrypt(
        "+".join((serial, str(owner), str(did))),
        mac.lower().replace(":", "") + MODEL[-4:],
    )
    key = hashlib.md5(seed.encode()).hexdigest()
    try:
        raw = base64.b64decode(raw, validate=True)
    except binascii.Error:
        pass
    stream = zlib.decompressobj()
    payload = stream.decompress(aes_decrypt(raw, key, True), 12 * 1024 * 1024)
    if not stream.eof:
        raise ValueError("Incomplete map")
    return RobotMap.FromString(payload)


def read_map(c, req):
    from xiaomi_control import control

    if req.get("model") != MODEL or req.get("map") != "ijai-s20":
        raise ValueError("Wrong model")
    did = req["did"]
    fields = [[1, 5], [10, 2]]
    rows = control(c, dict(req, request={"read": fields})).get("rows", [])
    v = {(i["siid"], i["piid"]): i["value"] for i in rows}
    dev = next(
        d
        for d in c.iter_devices(req["region"])
        if str(d.device_id) == did and d.model == MODEL
    )
    url = c.get_map_url(req["region"], f"{c.user_id}/{did}/0")
    if not url or not url.startswith("https://"):
        raise ValueError("Missing map")
    with c._session.get(
        url, stream=True, allow_redirects=False, timeout=12
    ) as response:
        if response.status_code != 200:
            raise ValueError("No map")
        raw = response.raw.read(8388608, decode_content=True)
    m = unpack(raw, v[1, 5], c.user_id, did, dev.mac)
    if m.mapHead.mapHeadId != v[10, 2]:
        raise ValueError("Map changed")
    return m


def render(m):
    import io, math
    from PIL import Image, ImageDraw, ImageFont
    from vacuum_map_parser_ijai.beautify_min import BeautifyMap

    h = m.mapHead
    w, t = h.sizeX, h.sizeY
    raw = m.mapData.mapData
    if not (
        0 < w <= 2048
        and 0 < t <= 2048
        and len(raw) == w * t
        and 0.01 <= h.resolution <= 0.2
    ):
        raise ValueError("Invalid grid")
    if set(raw) <= {0, 127, 128} and m.roomChain:
        if len(m.roomChain) > 64 or any(
            p.x >= w or p.y >= t for r in m.roomChain for p in r.points
        ):
            raise ValueError("Invalid chain")
        grid = BeautifyMap(h)
        grid.setMap(m.mapData)
        grid.transform()
        grid.roomColorByChain(m.roomChain)
        grid.fillInternalObstacles()
        grid.normalizeMap()
        raw = bytes(grid.getMap())
    scale = max(1, min(8, 3000 // max(w, t)))
    im = Image.new("RGBA", (w * scale, t * scale))
    draw = ImageDraw.Draw(im)
    colors = ["#456ba0", "#357b79", "#52668b", "#695c95", "#397190"]
    blocks = []
    prev = {}
    for y in range(t):
        row = raw[(t - y - 1) * w : (t - y) * w]
        x = 0
        active = {}
        while x < w:
            r = row[x]
            end = x + 1
            while end < w and row[end] == r:
                end += 1
            if r:
                room = (
                    -1
                    if r in (128, 255)
                    else r - 50 if 60 <= r <= 109 else r if 10 <= r < 60 else 0
                )
                key = (x, end, room)
                if key in prev:
                    block = prev[key]
                    block[3] += 1
                else:
                    block = [x, y, end - x, 1, room]
                    blocks.append(block)
                active[key] = block
                color = (
                    "#bbccdc"
                    if room < 0
                    else colors[room % len(colors)] if room else "#354555"
                )
                draw.rectangle(
                    (x * scale, y * scale, end * scale - 1, (y + 1) * scale - 1),
                    fill=color,
                )
            x = end
        prev = active

    def xy(p):
        return [
            round((p.x - h.minX) / h.resolution, 2),
            round(t - (p.y - h.minY) / h.resolution, 2),
        ]

    def px(p):
        return tuple(round(n * scale) for n in p[:2])

    def pose(field, color):
        if not m.HasField(field):
            return None
        p = getattr(m, field)
        pos = xy(p)
        x, y = px(pos)
        a = 4 * scale
        draw.ellipse(
            (x - a, y - a, x + a, y + a), fill=color, outline="#152135", width=scale
        )
        return pos + [round(math.degrees(p.phi), 1)]

    scene = dict(
        width=w,
        height=t,
        mm=round(h.resolution * 1000),
        blocks=blocks,
        bounds=[
            round(x * 1000)
            for x in (
                h.minX,
                h.minY,
                h.minX + (w - 1) * h.resolution,
                h.minY + (t - 1) * h.resolution,
            )
        ],
        walls=[],
        restricted=[],
        dry=[],
        zones=[],
        path=[],
        pngPadding=0,
    )
    for wall in m.virtualWalls:
        points = [xy(p) for p in wall.points]
        if len(points) != 4:
            continue
        if wall.type == 2:
            scene["walls"].append(points[::2])
            draw.line(list(map(px, points[::2])), fill="#ff6883", width=2 * scale)
        elif wall.type in (3, 6):
            scene["dry" if wall.type == 6 else "restricted"].append(points)
            draw.polygon(
                list(map(px, points)),
                outline="#ffb450" if wall.type == 6 else "#ff6883",
                width=2 * scale,
            )
    scene["dock"] = pose("chargeStation", "#48edaf")
    scene["bot"] = pose("currentPose", "#ffffff")
    rooms = []
    try:
        font = ImageFont.truetype("segoeuib.ttf", 9 * scale)
    except OSError:
        font = None
    for room in m.roomDataInfo:
        label = room.roomName[:48] or str(room.roomId)
        rooms.append(dict(id=room.roomId, name=label))
        if font and room.HasField("roomNamePost"):
            draw.text(
                px(xy(room.roomNamePost)),
                label,
                font=font,
                anchor="mm",
                fill="white",
                stroke_width=max(1, scale // 2),
                stroke_fill="#1a2539",
            )
    out = io.BytesIO()
    im.save(out, format="PNG")
    return dict(
        png=base64.b64encode(out.getvalue()).decode("ascii"), scene=scene, rooms=rooms
    )
