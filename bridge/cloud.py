"""BlankClean cloud adapter. Private pipes only. No local HTTP listener."""
import base64
from dataclasses import replace
import json
import sys
import logging
from urllib.parse import urlparse
import requests
from xcloud.connector import _XiaomiCloudConnector
from xcloud.errors import XiaomiCloudAuthError
from xiaomi_vacuum_sdk import MapRenderer, Palette, RenderOptions

MODEL = "xiaomi.vacuum.ov71gl"
REGIONS = {"ru", "de", "sg", "tw", "us", "i2"}
logging.disable(logging.CRITICAL)


class Meter(requests.adapters.HTTPAdapter):
    """Emit one constant marker per HTTP attempt, without headers or URL."""
    def send(self, request, **kwargs):
        print("BC_REQUEST", file=sys.stderr, flush=True)
        return super().send(request, **kwargs)


def metered(session):
    for scheme in ("https://", "http://"):
        session.mount(scheme, Meter())
    return session


def output(**result):
    print(json.dumps(result, ensure_ascii=True), flush=True)


def image(data):
    return base64.b64encode(data).decode("ascii")


def renderer(scale=6):
    colors = ((39,91,85),(52,73,113),(116,91,58),(79,69,106),(38,86,109))
    palette = Palette(wall=(187,205,216),floor=(63,82,92),path=(140,250,218),
                      room_colors=colors*2, charger=(70,229,169), vacuum_outline=(24,44,55))
    return MapRenderer(RenderOptions(
        scale=scale, palette=palette, border=round(22 * scale / 6),
        path_width=max(1, round(scale / 2)), vacuum_radius=3 * scale,
        charger_radius=round(10 * scale / 6),
    ))


def render_data(data):
    # Render linework and markers at display density, without changing map coordinates.
    # Limit the long edge on large floors to cap working memory.
    extent = max(data.width, data.height, 1)
    scale = max(1, min(16, 3200 // (extent + 8)))
    return renderer(scale).render_map_data(data)


def render_full(data, did, model=MODEL):
    if model == "xiaomi.vacuum.c102gl":
        from xiaomi_vacuum_sdk.map.dreame_map_decoder import DreameMapDecoder
        return render_data(DreameMapDecoder().decode(data))
    return renderer().render_map(data, model=model, device_id=did)


def render(data, did):
    return render_full(data, did).png


def geometry(result, model=MODEL, *, room_offset=7):
    from xiaomi_vacuum_sdk.map.map_point import MapPoint
    from xiaomi_vacuum_sdk.map.coordinate_system import CoordinateSystem
    m = result.map_data
    coords = CoordinateSystem.for_map(m, 1)
    def xy(p):
        return [round(v, 2) for v in coords.to_image(p)]
    def at(p):
        return xy(p) + [p.angle] if p else None
    def polys(group):
        return [[xy(q) for q in zone.corners()] for zone in group]
    lines = []
    if model == "xiaomi.vacuum.c102gl":
        room_offset = -2
    # Combine adjacent runs vertically. Keep the device origin for inverse projection.
    prev = {}
    for y in range(m.height):
        start = (m.height - 1 - y) * m.width
        row = m.pixels[start:start + m.width]
        x, active = 0, {}
        while x < m.width:
            value = row[x]
            stop = x+1
            while stop < m.width and row[stop] == value:
                stop += 1
            if value:
                room = -1 if value > 63 else (value + room_offset if value >= 3 else 0)
                key = (x, stop, room)
                if key in prev:
                    block = prev[key]
                    block[3] += 1
                else:
                    block = [x, y, stop-x, 1, room]
                    lines.append(block)
                active[key] = block
            x = stop
        prev = active
    path = [xy(p)+[int(p.travel)] for p in m.path]
    if len(path)>24000:
        path = path[::(len(path)+23999)//24000]+[path[-1]]
    return dict(width=m.width, height=m.height, mm=m.resolution,
        bounds=[round(m.origin_x),round(m.origin_y),round(m.origin_x+(m.width-1)*m.resolution),
                round(m.origin_y+(m.height-1)*m.resolution)], blocks=lines,
        bot=at(m.vacuum), dock=at(m.charger), path=path,
        restricted=polys(m.no_go_zones),dry=polys(m.no_mop_zones),zones=polys(m.zones),
        walls=[[xy(MapPoint(w.start_x,w.start_y)),xy(MapPoint(w.end_x,w.end_y))] for w in m.virtual_walls])


def pair(c, region):
    pic,url,seconds = c.start_qr_login()
    if not pic.startswith((b"\x89PNG", b"\xff\xd8", b"GIF8")) or urlparse(url).scheme != "https":
        return output(error="Xiaomi не вернула QR-код.")
    output(qr=image(pic))
    if not c.poll_qr_login(url,min(330,int(seconds))):
        return output(error="Время входа истекло. Запросите новый код.")
    devices = {}
    for d in c.iter_devices(region):
        if ".vacuum." in (d.model or "") and d.token:
            devices[d.device_id] = dict(model=d.model, ip=d.local_ip or "", name=d.name, token=d.token, did=str(d.device_id))
    if not devices:
        return output(error="Нет роботов с доступным токеном miIO. Проверьте регион и аккаунт владельца в Xiaomi Home.")
    output(devices=list(devices.values()),session=dict(user_id=c.user_id,service_token=c.service_token,
           ssecurity=c.ssecurity,device_id=c.device_id),region=region)


def current_map_object(c, req):
    if (req.get("model") != "deerma.vacuum.a2505" or req.get("map") != "deerma"
            or req.get("currentMap") != [4, 1]):
        return None
    return map_object(c, req, 1, [])


def map_object(c, req, action, params):
    response = c.call_action(req["region"], req["did"], 4, action, params)
    if not response or response.get("code") != 0:
        return None
    result = response.get("result") or {}
    if (result.get("code") != 0 or str(result.get("did")) != req["did"]
            or result.get("siid") != 4 or result.get("aiid") != action):
        return None
    items = result.get("out")
    if not isinstance(items, list):
        return None
    # Для списка этажей пустой ответ с кодом успеха означает отсутствие карт.
    if action == 2 and not items:
        return ""
    for item in items:
        if isinstance(item, dict):
            if item.get("piid") != 8:
                continue
            item = item.get("value")
        if action == 2 and item == "" and len(items) == 1:
            return ""
        if isinstance(item, str) and 0 < len(item) <= 2048:
            return item
    return None


def fetch(c, req):
    if req.get("map") == "ijai-s20":
        from s20 import read_map, render as render_s20
        return output(**render_s20(read_map(c, req)))
    c.restore_session(**req["session"])
    model = req.get("model", MODEL)
    name = current_map_object(c, req) if "currentMap" in req else req["object"]
    if not name:
        return output(error="X90 Ultra не вернул имя текущей карты. Проверьте карту в Xiaomi Home.")
    return map_file(req, c.get_map_url(req["region"], name), model)


def archive(c, req):
    from deerma import cloud as deerma_cloud
    if req.get("model") != "deerma.vacuum.a2505" or req.get("map") != "deerma":
        return output(error="Нет поддержки этой модели.")
    c.restore_session(**req["session"])
    request, key = req["request"], req["key"]
    if request == "bitResults":
        events = c.get_device_fault_messages(req["region"], str(req["did"]), {"siid": 7, "eiid": 1})
        results = []
        for event in events:
            stamp = event.get("timestamp")
            if stamp and 1 <= event["code"] <= 42:
                results.append(dict(code=event["code"], timestamp=stamp // 1000 if stamp >= 10**12 else stamp))
        return output(events=results)
    if request == "messages":
        events = c.get_device_fault_messages(req["region"], str(req["did"]), {"siid": 4, "eiid": 3})
        return output(messages=[dict(code=event["code"], timestamp=event.get("timestamp")) for event in events])
    if request == "firmware":
        return output(**deerma_cloud.firmware(c, req))
    if request in ("history", "record"):
        entries = deerma_cloud.records(c, req)
        if request == "history":
            return output(records=[entry for entry, _ in entries])
        name = next((obj for entry, obj in entries if key and entry.get("key") == key), None)
        if not name:
            return output(error="Запись недоступна. Обновите историю уборок.")
    elif request == "floors" and req.get("action") == [4, 2]:
        name = map_object(c, req, 2, [])
        if name == "":
            return output(floors=[])
        if name is None:
            return output(error="Не удалось получить список этажей Xiaomi Home. Повторите запрос.")
    elif request == "floor" and req.get("action") == [4, 3] and 0 <= int(key) <= 99:
        name = map_object(c, req, 3, [int(key)])
    else:
        return output(error="Неизвестный запрос.")
    if not name:
        return output(error="Xiaomi Home не вернул карту.")
    return map_file(req, deerma_cloud.map_url(c, req, name), req["model"])


def map_file(req, url, model):
    if not url or urlparse(url).scheme != "https":
        return output(error="Нет ссылки на карту. Проверьте, что карта сохранена в Xiaomi Home.")
    with metered(requests.Session()) as download, download.get(url,timeout=12,stream=True,allow_redirects=False) as response:
        if response.status_code != 200:
            return output(error="Карта пока недоступна в Xiaomi Home.")
        data = response.raw.read(16 * 1024 * 1024, decode_content=True)
    if req.get("request") == "floors":
        from deerma import cloud as deerma_cloud
        return output(floors=deerma_cloud.floors(data))
    if req.get("map") == "deerma":
        from deerma.map import decode
        try:
            floor_map, floor, settings, saved, obstacles, layers = decode(data)
        except (ValueError, KeyError, TypeError, RuntimeError, OverflowError):
            return output(error="Не удалось разобрать карту X90 Ultra. Обновите карту в Xiaomi Home.")
        if req.get("request") == "floor" and floor != int(req["key"]):
            return output(error="Карта изменилась. Обновите список этажей.")
        # На текущей карте разметка рисуется поверх PNG, чтобы при правке не оставались старые границы.
        vector = req.get("op") != "deerma_cloud"
        if vector:
            floor_map = replace(floor_map, virtual_walls=(), no_go_zones=(), no_mop_zones=())
        result = render_data(floor_map)
        rooms = [dict(id=room.id, number=room.id - 2, name=room.name, **settings[room.id]) for room in floor_map.segments]
        scene = geometry(result, model, room_offset=0)
        scene.update(layers)
        scene["vectorMarkings"] = vector
        scene["obstacles"] = obstacles
        scene["pngPadding"] = result.coordinates.offset / result.coordinates.scale
        if req.get("op") == "deerma_cloud":
            return output(png=image(result.png), scene=scene, floor=floor)
        return output(png=image(result.png), scene=scene, rooms=rooms, floor=floor, saved=saved)
    result = render_full(data, req["did"], model)
    output(png=image(result.png),scene=geometry(result, model))


def main():
    req=json.loads(sys.stdin.readline())
    if req.get("op") == "roborock":
        from rr_cloud import serve
        return serve(req, sys.stdin, output)
    if req.get("op") in ("ecovacs", "eufy", "tuya"):
        from partners import serve
        return serve(req, sys.stdin, output)
    if req.get("op") in ("dreame", "mova", "trouver"):
        from dreame import serve
        return serve(req, metered(requests.Session()), sys.stdin, output)
    if req.get("region") not in REGIONS:
        return output(error="Проверьте регион Xiaomi Home.")
    connector=_XiaomiCloudConnector()
    metered(connector._session)
    try:
        if req.get("op") == "xiaomi_control":
            from xiaomi_control import control
            return output(**control(connector, req))
        if req.get("op") == "deerma_events":
            from deerma.events import serve
            return serve(req, output)
        if req.get("op") == "login":
            pair(connector,req["region"])
        elif req.get("op")=="address":
            connector.restore_session(**req["session"])
            for d in connector.iter_devices(req["region"]):
                if str(d.device_id) == req["did"] and d.model == req.get("model", MODEL):
                    return output(ip=d.local_ip)
            output(ip=None)
        elif req.get("op") == "deerma_cloud":
            archive(connector, req)
        elif req.get("op")=="map":
            fetch(connector,req)
    except XiaomiCloudAuthError:
        output(error="Сеанс истёк. Подключитесь по QR-коду заново.")
    except requests.RequestException:
        if req.get("op") == "xiaomi_control" and "read" not in req.get("request", {}):
            return output(error="Xiaomi Home не подтвердил команду. Проверьте состояние робота.")
        output(error="Нет связи с Xiaomi. Проверьте интернет и повторите попытку.")
    except Exception:
        if req.get("op") == "xiaomi_control":
            return output(error="Некорректный ответ Xiaomi Home. Проверьте состояние робота.")
        if req.get("op") == "deerma_cloud":
            return output(error="Не удалось прочитать данные X90 Ultra в Xiaomi Home.")
        output(error="Не удалось прочитать карту Xiaomi." if req.get("op")=="map" else "Ошибка входа в Xiaomi Home. Проверьте регион или используйте локальный доступ.")


if __name__=="__main__":
    main()
