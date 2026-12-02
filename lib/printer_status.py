"""Maestro's printer status helper (2.15.0): a Bambu Lab printer's status, read only.

Maestro starts this while the Podium's Printer module shows, and stops it when
the page stops asking. It connects to the printer on the home network (MQTT
over TLS, port 8883), checks the printer's certificate against the fingerprint
in secrets.ini before the access code is sent, subscribes to the printer's own
reports and writes the few fields the module shows to a small JSON file, only
when they change. It never publishes: there is no code here that sends the
printer a request or a command. It exits by itself when Maestro is gone, or
hasn't touched the lease file for LEASE seconds (the page stopped asking), and
at once if another helper already writes the same file.

The file says when the printer was last heard from, and is written at least
every HEARTBEAT seconds while connected, so the module can tell fresh from
stale. A filament's color is named from Bambu Studio's own table of Bambu's
colors, and the printer's model from its printer definitions by the serial,
each read once, if Bambu Studio is installed.

    pythonw -I printer_status.py --secrets FILE --out FILE --parent PID --lease FILE
    pythonw -I printer_status.py --replay FILE --out FILE --parent PID [--speed N] [--then-exit]

--replay plays a recording (one {"t": seconds, "message": {...}} per line)
instead of connecting, for tests: no network, no secrets. At its end the
printer goes quiet, as a real one does when it's switched off. --colors FILE
names colors from that table instead of Bambu Studio's, and --printers FOLDER
the model from the definitions there.
"""
import argparse
import configparser
import ctypes
import hashlib
import ipaddress
import json
import os
import re
import socket
import ssl
import struct
import sys
import time
import traceback

PORT = 8883
FORMAT = 1
WRITE_GAP = 2.0          # seconds between writes when only readings change
HEARTBEAT = 30.0         # a connected status is written at least this often, so its age shows
SILENT_LIMIT = 20.0      # a connected printer reports about once a second
PING_EVERY = 30.0
LEASE = 20.0             # seconds Maestro may go without asking before this stops
HOME_NETWORKS = tuple(ipaddress.IPv4Network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))
RETRY_WAITS = (5, 10, 20, 30, 60)
# Bambu Studio's table of Bambu's filament colors: its own copy, kept current, then the installed one.
COLOR_TABLES = (
    ("APPDATA", "BambuStudio", "system", "BBL", "filament", "filaments_color_codes.json"),
    ("ProgramFiles", "Bambu Studio", "resources", "profiles", "BBL", "filament", "filaments_color_codes.json"),
)
TABLE_LIMIT = 4 << 20
# Bambu Studio's printer definitions, which name each model with the first
# three characters of its serials ("22E" is the P2S): its own copy, then the installed one.
PRINTER_TABLES = (
    ("APPDATA", "BambuStudio", "printers"),
    ("ProgramFiles", "Bambu Studio", "resources", "printers"),
)
DEFINITION_LIMIT = 256 << 10
UNREACHABLE = "The printer isn't answering at {}. Maestro keeps trying; if its address changed, update Host under [Printer] in secrets.ini."
CONNACK = {
    1: "The printer refused the connection's protocol.",
    2: "The printer refused the connection.",
    3: "The printer's status service isn't available.",
    4: "The printer refused the access code. Check AccessCode under [Printer] in secrets.ini.",
    5: "The printer refused the access code. Check AccessCode under [Printer] in secrets.ini.",
}


class SetupError(Exception):
    """secrets.ini's [Printer] is missing or wrong; the message says which part."""


class Refused(Exception):
    """The printer said no, or isn't the printer: trying again won't help."""

    def __init__(self, state, message):
        super().__init__(message)
        self.state = state


# ---- settings

def read_settings(path):
    """Host, serial, access code and certificate fingerprint from [Printer]."""
    ini = configparser.ConfigParser(interpolation=None, strict=False)
    try:
        with open(path, encoding="utf-8-sig") as handle:
            ini.read_file(handle)
    except (OSError, configparser.Error, UnicodeDecodeError):
        raise SetupError("secrets.ini couldn't be read.")
    if not ini.has_section("Printer"):
        raise SetupError("Add the printer under [Printer] in secrets.ini.")
    get = lambda key: ini.get("Printer", key, fallback="").strip()
    return check_settings(get("Host"), get("Serial"), get("AccessCode"), get("Fingerprint"))


def check_settings(host, serial, code, fingerprint):
    """The same rules as Maestro's PrinterSettingsProblem: a private IPv4
    address, so the access code never leaves the home network."""
    try:
        address = ipaddress.IPv4Address(host)
    except ValueError:
        raise SetupError("Host under [Printer] must be the printer's IP address, such as 192.168.1.20.")
    if not any(address in network for network in HOME_NETWORKS):
        raise SetupError("Host under [Printer] must be an address on your home network.")
    if not re.fullmatch(r"[A-Z0-9]{8,20}", serial):
        raise SetupError("Serial under [Printer] must be the printer's serial number.")
    if not re.fullmatch(r"[A-Za-z0-9]{6,16}", code):
        raise SetupError("AccessCode under [Printer] must be the printer's LAN access code.")
    fingerprint = re.sub(r"[\s:]", "", fingerprint).upper()
    if not re.fullmatch(r"[0-9A-F]{64}", fingerprint):
        raise SetupError("Fingerprint under [Printer] must be the printer's certificate fingerprint (SHA-256).")
    return {"host": str(address), "serial": serial, "code": code, "fingerprint": fingerprint}


# ---- MQTT 3.1.1, the few packets this needs

def enc_str(text):
    data = text.encode("utf-8")
    return struct.pack("!H", len(data)) + data


def enc_len(n):
    out = bytearray()
    while True:
        digit = n % 128
        n //= 128
        if n:
            digit |= 0x80
        out.append(digit)
        if not n:
            return bytes(out)


def packet(kind, body=b""):
    return bytes([kind]) + enc_len(len(body)) + body


def connect_packet(client_id, code):
    head = enc_str("MQTT") + bytes([4, 0xC2]) + struct.pack("!H", 60)   # user name, password, clean session
    return packet(0x10, head + enc_str(client_id) + enc_str("bblp") + enc_str(code))


def subscribe_packet(serial):
    return packet(0x82, struct.pack("!H", 1) + enc_str("device/" + serial + "/report") + bytes([0]))


def publish_payload(kind, body):
    """A PUBLISH packet's topic and payload; above QoS 0 a packet number sits between."""
    if len(body) < 2:
        return None, b""
    size = struct.unpack("!H", body[:2])[0]
    start = 2 + size + (2 if kind & 0x06 else 0)
    return body[2:2 + size].decode("utf-8", "replace"), body[start:]


def read_exact(sock, n):
    data = b""
    while len(data) < n:
        chunk = sock.recv(n - len(data))
        if not chunk:
            raise ConnectionError("the printer closed the connection")
        data += chunk
    return data


def read_packet(sock, wait):
    """One packet as (kind, body), or None if none starts within `wait` seconds."""
    sock.settimeout(wait)
    try:
        first = read_exact(sock, 1)[0]
    except (socket.timeout, TimeoutError):
        return None
    sock.settimeout(15)
    size, scale = 0, 1
    for _ in range(4):
        digit = read_exact(sock, 1)[0]
        size += (digit & 127) * scale
        if not digit & 128:
            break
        scale *= 128
    else:
        raise ConnectionError("the printer sent a malformed packet")
    if size > 1 << 20:
        raise ConnectionError("the printer sent a packet too large to read")
    return first, (read_exact(sock, size) if size else b"")


# ---- what the module shows

def merge(into, update):
    """A report into what's known: a full report replaces, a partial one adds."""
    for key, value in update.items():
        if isinstance(value, dict) and isinstance(into.get(key), dict):
            merge(into[key], value)
        else:
            into[key] = value


def number(value, low=None, high=None):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    if value != value or (low is not None and value < low) or (high is not None and value > high):
        return None
    return round(value)


def text(value, limit):
    return value.strip()[:limit] if isinstance(value, str) else ""


def hms_code(entry):
    try:
        attr, code = int(entry["attr"]), int(entry["code"])
    except (KeyError, TypeError, ValueError):
        return None
    if not (0 <= attr <= 0xFFFFFFFF and 0 <= code <= 0xFFFFFFFF):
        return None
    return "%04X_%04X_%04X_%04X" % (attr >> 16, attr & 0xFFFF, code >> 16, code & 0xFFFF)


def decimal(value, low, high):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return round(value, 2) if low <= value <= high else None


def fan(value):
    """A fan's speed as a percentage, near enough: the printer counts 0 to 15,
    shown to the nearest 10%."""
    speed = number(value, 0, 15)
    return None if speed is None else int(round(speed / 15 * 10)) * 10


def wifi(value):
    """The printer's Wi-Fi signal, "-33dBm" as -33."""
    if not isinstance(value, str) or not re.fullmatch(r"-?\d{1,3}dBm", value.strip()):
        return None
    return number(value.strip()[:-3], -120, 0)


def light(report):
    for node in report.get("lights_report") or []:
        if isinstance(node, dict) and node.get("node") == "chamber_light" and node.get("mode") in ("on", "off", "flashing"):
            return node["mode"]
    return ""


def ams_climate(report):
    """The first AMS's humidity (percent) and temperature."""
    ams = report.get("ams")
    units = ams.get("ams") if isinstance(ams, dict) else None
    unit = units[0] if isinstance(units, list) and units and isinstance(units[0], dict) else None
    if unit is None:
        return None
    return {"humidity": number(unit.get("humidity_raw"), 0, 100), "temperature": number(unit.get("temp"), -20, 120)}


def color_tables():
    return [os.path.join(os.environ[base], *parts) for base, *parts in COLOR_TABLES if os.environ.get(base)]


def load_color_names(paths):
    """Bambu's filament color names from the first table that reads: its
    entries of a single color, as {(material, "#RRGGBBAA"): name}. A pair named
    twice is left out, since the printer's report can't tell them apart."""
    for path in paths:
        try:
            if os.path.getsize(path) > TABLE_LIMIT:
                continue
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, ValueError):
            continue
        names, twice = {}, set()
        entries = data.get("data") if isinstance(data, dict) else None
        for entry in entries if isinstance(entries, list) else []:
            if not isinstance(entry, dict):
                continue
            material, colors, words = entry.get("fila_id"), entry.get("fila_color"), entry.get("fila_color_name")
            name = words.get("en") if isinstance(words, dict) else None
            if not (isinstance(material, str) and re.fullmatch(r"[A-Za-z0-9]{1,16}", material)
                    and isinstance(colors, list) and len(colors) == 1
                    and isinstance(colors[0], str) and re.fullmatch(r"#[0-9A-Fa-f]{8}", colors[0])
                    and isinstance(name, str) and 0 < len(name.strip()) <= 40 and name.strip().isprintable()):
                continue
            key = (material.upper(), colors[0].upper())
            if key in names:
                twice.add(key)
            names[key] = name.strip()
        for key in twice:
            names.pop(key, None)
        if names:
            return names
    return {}


def printer_tables():
    return [os.path.join(os.environ[base], *parts) for base, *parts in PRINTER_TABLES if os.environ.get(base)]


def model_name(serial, folders):
    """The printer's model ("P2S") from Bambu Studio's printer definitions,
    matched by the serial's first three characters; "" when none says."""
    if not isinstance(serial, str) or not re.fullmatch(r"[A-Z0-9]{3}.*", serial):
        return ""
    for folder in folders:
        try:
            files = sorted(name for name in os.listdir(folder) if name.lower().endswith(".json"))[:64]
        except OSError:
            continue
        for name in files:
            path = os.path.join(folder, name)
            try:
                if os.path.getsize(path) > DEFINITION_LIMIT:
                    continue
                with open(path, encoding="utf-8") as handle:
                    data = json.load(handle)
            except (OSError, ValueError):
                continue
            for entry in data.values() if isinstance(data, dict) else []:
                if not isinstance(entry, dict) or entry.get("sn_prefix") != serial[:3]:
                    continue
                words = entry.get("display_name")
                words = re.sub(r"^Bambu Lab\s+", "", words.strip()) if isinstance(words, str) else ""
                if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 +.-]{0,23}", words):
                    return words
    return ""


def trays(report, names=None):
    ams = report.get("ams")
    if not isinstance(ams, dict) or not isinstance(ams.get("ams"), list):
        return []
    current = number(ams.get("tray_now"))
    shown = []
    for unit in ams["ams"][:4]:
        if not isinstance(unit, dict) or not isinstance(unit.get("tray"), list):
            continue
        unit_id = number(unit.get("id"), 0, 3)
        for tray in unit["tray"][:4]:
            if not isinstance(tray, dict):
                continue
            slot = number(tray.get("id"), 0, 3)
            kind = text(tray.get("tray_type"), 16)
            color = tray.get("tray_color")
            if unit_id is None or slot is None:
                continue
            color = color.upper() if isinstance(color, str) and re.fullmatch(r"[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?", color) else ""
            material = tray.get("tray_info_idx")
            remain = number(tray.get("remain"), 0, 100)
            weight = number(tray.get("tray_weight"), 1, 10000)
            length = number(tray.get("total_len"), 1, 5000000)   # millimeters, the whole spool
            index = unit_id * 4 + slot
            shown.append({
                "slot": index,
                "type": kind,
                "name": text(tray.get("tray_sub_brands"), 40),
                "color": color[:6],
                "colorName": (names or {}).get((material.upper(), "#" + color.ljust(8, "F")), "") if isinstance(material, str) and color else "",
                "remain": remain,
                "grams": round(weight * remain / 100) if remain is not None and weight is not None else None,
                "meters": round(length * remain / 100000) if remain is not None and length is not None else None,
                "active": current == index,
            })
    return shown


def chamber(report):
    try:
        value = report["device"]["ctc"]["info"]["temp"]
    except (KeyError, TypeError):
        return None
    value = number(value, 0)
    if value is None:
        return None
    return value & 0xFFFF if value > 0xFFFF else value


def summary(report, names=None):
    """The fields the module shows, from everything the printer has reported."""
    stage = report.get("gcode_state")
    errors = [code for code in (hms_code(entry) for entry in report.get("hms") or [] if isinstance(entry, dict)) if code]
    error = number(report.get("print_error"), 0, 0xFFFFFFFF)
    if error:
        errors.append("%04X_%04X" % (error >> 16, error & 0xFFFF))
    return {
        "stage": stage if isinstance(stage, str) and re.fullmatch(r"[A-Z_]{1,16}", stage) else "",
        "job": text(report.get("subtask_name"), 120),
        "percent": number(report.get("mc_percent"), 0, 100),
        "remaining": number(report.get("mc_remaining_time"), 0),
        "layer": number(report.get("layer_num"), 0),
        "layers": number(report.get("total_layer_num"), 0),
        "nozzle": number(report.get("nozzle_temper"), -50, 600),
        "nozzleTarget": number(report.get("nozzle_target_temper"), 0, 600),
        "bed": number(report.get("bed_temper"), -50, 300),
        "bedTarget": number(report.get("bed_target_temper"), 0, 300),
        "chamber": chamber(report),
        "step": number(report.get("stg_cur"), -1, 255),
        "errors": errors[:8],
        "trays": trays(report, names),
        "speed": number(report.get("spd_lvl"), 1, 4),
        "speedPercent": number(report.get("spd_mag"), 1, 300),
        "plate": number(report.get("plate_idx"), 1, 99),
        "plates": number(report.get("plate_cnt"), 1, 99),
        "fans": {"part": fan(report.get("cooling_fan_speed")), "aux": fan(report.get("big_fan1_speed")), "chamber": fan(report.get("big_fan2_speed"))},
        "ams": ams_climate(report),
        "nozzleSize": decimal(report.get("nozzle_diameter"), 0.1, 2.0),
        "light": light(report),
        "wifi": wifi(report.get("wifi_signal")),
    }


class StatusFile:
    """The module's file, written whole (a temporary file, then replaced) and
    only when what it shows changes; readings at most every WRITE_GAP seconds.
    It also says when the printer was last heard from ("heard", Unix time in
    milliseconds) and its model, when known; a connected status is written
    again at least every HEARTBEAT seconds, so its age is never more than that
    out of date."""

    def __init__(self, path):
        self.path = path
        self.written = None      # what the file shows, less "heard" and "model"
        self.pending = None
        self.last = 0.0
        self.heard = None
        self.model = ""

    def set(self, state, message="", shown=None, now=None, heard=None):
        now = time.monotonic() if now is None else now
        if heard is not None:
            self.heard = heard
        status = {"format": FORMAT, "state": state, "message": message, "print": shown}
        if status == self.written:
            self.pending = None
            return self._beat(now)
        urgent = self.written is None or self.written["state"] != state or (
            shown and (self.written["print"] or {}).get("stage") != shown.get("stage"))
        if not urgent and now - self.last < WRITE_GAP:
            self.pending = status
            return False
        return self._write(status, now)

    def flush(self, now=None):
        now = time.monotonic() if now is None else now
        if self.pending and now - self.last >= WRITE_GAP:
            return self._write(self.pending, now)
        return self._beat(now)

    def _beat(self, now):
        if self.written and self.written["state"] == "connected" and now - self.last >= HEARTBEAT:
            return self._write(self.written, now)
        return False

    def _write(self, status, now):
        temporary = self.path + ".tmp"
        with open(temporary, "w", encoding="utf-8") as handle:
            json.dump(dict(status, heard=self.heard, model=self.model), handle, separators=(",", ":"))
        for attempt in range(5):
            try:
                os.replace(temporary, self.path)
                break
            except PermissionError:     # Maestro reading it at that moment
                if attempt == 4:
                    self.pending = status
                    return False
                time.sleep(0.05)
        self.written, self.pending, self.last = status, None, now
        return True


# ---- Maestro still running

class Wanted:
    """Whether Maestro still wants the status: its process is running (held open,
    so a reused process number can't stand in for it) and, with a lease file, it
    touched the file within LEASE seconds. Maestro touches it at each ask."""

    def __init__(self, pid, lease=None):
        self.lease = lease
        self.kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        self.kernel.OpenProcess.restype = ctypes.c_void_p
        self.kernel.OpenProcess.argtypes = (ctypes.c_uint32, ctypes.c_int, ctypes.c_uint32)
        self.kernel.WaitForSingleObject.restype = ctypes.c_uint32
        self.kernel.WaitForSingleObject.argtypes = (ctypes.c_void_p, ctypes.c_uint32)
        self.handle = self.kernel.OpenProcess(0x00100000, 0, pid)    # SYNCHRONIZE

    def alive(self):
        if not self.handle or self.kernel.WaitForSingleObject(self.handle, 0) != 0x102:   # WAIT_TIMEOUT: still running
            return False
        if self.lease is None:
            return True
        try:
            return time.time() - os.path.getmtime(self.lease) < LEASE
        except OSError:
            return False


class OnlyOne:
    """One helper per status file: a named mutex, Windows' own, held until this
    process ends, which a second helper for the same file finds taken."""

    def __init__(self, out):
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.CreateMutexW.restype = ctypes.c_void_p
        kernel.CreateMutexW.argtypes = (ctypes.c_void_p, ctypes.c_int, ctypes.c_wchar_p)
        name = "Local" + chr(92) + "MaestroPrinterStatus-" + hashlib.sha256(os.path.abspath(out).lower().encode("utf-8")).hexdigest()[:24]
        self.handle = kernel.CreateMutexW(None, 0, name)
        self.first = bool(self.handle) and ctypes.get_last_error() != 183     # ERROR_ALREADY_EXISTS


def now_ms():
    return int(time.time() * 1000)


# ---- the connection

def handle_report(known, topic, payload, serial):
    if topic != "device/" + serial + "/report":
        return False
    try:
        message = json.loads(payload)
    except ValueError:
        return False
    report = message.get("print") if isinstance(message, dict) else None
    if not isinstance(report, dict):
        return False
    merge(known, report)
    return True


def listen(settings, status, wanted, names=None):
    """One connection, until it fails (ConnectionError, OSError) or Maestro no longer wants it."""
    raw = socket.create_connection((settings["host"], PORT), timeout=5)
    try:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE     # checked against the fingerprint next, before anything is sent
        sock = context.wrap_socket(raw, server_hostname=settings["serial"])
    except BaseException:
        raw.close()
        raise
    with sock:
        if hashlib.sha256(sock.getpeercert(binary_form=True)).hexdigest().upper() != settings["fingerprint"]:
            raise Refused("certificate", "The printer at " + settings["host"] + " showed a different certificate, so nothing was sent. If it's still your printer, update Fingerprint under [Printer] in secrets.ini.")
        sock.sendall(connect_packet("maestro-" + os.urandom(4).hex(), settings["code"]))
        reply = read_packet(sock, 10)
        if not reply or reply[0] != 0x20 or len(reply[1]) != 2:
            raise ConnectionError("no answer to the sign-in")
        if reply[1][1]:
            raise Refused("refused", CONNACK.get(reply[1][1], "The printer refused the connection."))
        sock.sendall(subscribe_packet(settings["serial"]))
        known = {}
        heard = pinged = time.monotonic()
        while wanted.alive():
            now = time.monotonic()
            if now - heard > SILENT_LIMIT:
                raise ConnectionError("the printer stopped reporting")
            if now - pinged >= PING_EVERY:
                sock.sendall(packet(0xC0))     # PINGREQ, which MQTT needs to keep the connection
                pinged = now
            status.flush()
            got = read_packet(sock, 1.0)
            if got is None:
                continue
            kind, body = got
            if kind == 0x90 and body[2:3] == bytes([0x80]):
                raise Refused("refused", "The printer refused to share its status. A firmware update may have changed what it allows on the home network.")
            if kind & 0xF0 != 0x30:
                continue
            topic, payload = publish_payload(kind, body)
            if handle_report(known, topic, payload, settings["serial"]):
                heard = time.monotonic()
                status.set("connected", "", summary(known, names), heard=now_ms())


def run_live(args, status, wanted):
    try:
        settings = read_settings(args.secrets)
    except SetupError as problem:
        status.set("notSetUp", str(problem))
        return 2
    names = load_color_names([args.colors] if args.colors else color_tables())
    status.model = model_name(settings["serial"], [args.printers] if args.printers else printer_tables())
    failures = 0
    status.set("connecting")
    while wanted.alive():
        try:
            listen(settings, status, wanted, names)
            return 0
        except Refused as refusal:
            status.set(refusal.state, str(refusal))
            return 3
        except (OSError, ConnectionError, ssl.SSLError):
            # A connection that worked starts the waits again from the shortest.
            # The last print stays in the file, so the module can show it as it was.
            failures = 1 if (status.written or {}).get("state") == "connected" else failures + 1
            status.set("unreachable", UNREACHABLE.format(settings["host"]), (status.written or {}).get("print"))
        wait_until = time.monotonic() + RETRY_WAITS[min(failures, len(RETRY_WAITS)) - 1]
        while time.monotonic() < wait_until and wanted.alive():
            time.sleep(1)
    return 0


def run_replay(args, status, wanted):
    names = load_color_names([args.colors] if args.colors else color_tables())
    known = {}
    start = time.monotonic()
    with open(args.replay, encoding="utf-8") as handle:
        for line in handle:
            if not wanted.alive():
                return 0
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if args.speed > 0:
                while time.monotonic() - start < float(row.get("t", 0)) / args.speed and wanted.alive():
                    time.sleep(0.05)
            report = (row.get("message") or {}).get("print")
            if isinstance(report, dict):
                merge(known, report)
                status.set("connected", "", summary(known, names), heard=now_ms())
            status.flush()
    status.flush(now=time.monotonic() + WRITE_GAP)
    if args.then_exit:
        return 0
    # The recording's end: the printer goes quiet, as a live one switched off does.
    quiet = time.monotonic()
    while wanted.alive() and time.monotonic() - quiet < SILENT_LIMIT:
        time.sleep(0.5)
        status.flush()
    if wanted.alive():
        status.set("unreachable", "The recording ended, as a printer that stops reporting does.", (status.written or {}).get("print"))
    while wanted.alive():
        time.sleep(1)
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--secrets")
    parser.add_argument("--replay")
    parser.add_argument("--out", required=True)
    parser.add_argument("--parent", type=int, required=True)
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--then-exit", action="store_true")
    parser.add_argument("--lease")
    parser.add_argument("--colors")
    parser.add_argument("--printers")
    args = parser.parse_args(argv)
    only = OnlyOne(args.out)
    if not only.first:
        return 4      # another helper already writes this file
    status = StatusFile(args.out)
    wanted = Wanted(args.parent, args.lease)
    try:
        if args.replay:
            return run_replay(args, status, wanted)
        if not args.secrets:
            status.set("notSetUp", "Add the printer under [Printer] in secrets.ini.")
            return 2
        return run_live(args, status, wanted)
    except Exception as error:    # a fault here: Maestro starts it again later
        frames = traceback.extract_tb(error.__traceback__)
        where = ", line %d" % frames[-1].lineno if frames else ""
        status.set("failed", "The printer status helper stopped (%s%s). Maestro starts it again shortly." % (type(error).__name__, where))
        return 1


if __name__ == "__main__":
    sys.exit(main())
