"""Tests for lib\\printer_status.py (2.15.0), the Printer module's helper.

Run by tests\\run-tests.ps1 with the Python Maestro runs the helper with. No
network: the connection is a stand-in that plays the printer's side. Prints
"PASS n FAIL m", then one line per failure.
"""
import hashlib
import importlib.util
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import types

sys.dont_write_bytecode = True    # no __pycache__ left in lib
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("printer_status", os.path.join(HERE, "..", "lib", "printer_status.py"))
ps = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ps)

results = []


def check(name, ok):
    results.append((name, bool(ok)))


def raises(kind, run):
    try:
        run()
    except kind as error:
        return error
    return None


PIN_CERT = b"stand-in certificate"
PIN = hashlib.sha256(PIN_CERT).hexdigest().upper()
SETTINGS = {"host": "192.168.68.66", "serial": "22E8AJ631404508", "code": "ab12CD34", "fingerprint": PIN}
fixtures = os.path.join(HERE, "fixtures")
work = tempfile.mkdtemp(prefix="maestro-printer-tests-")


def read_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def rows(name):
    with open(os.path.join(fixtures, name), encoding="utf-8") as handle:
        return [json.loads(line) for line in handle]


# ---- settings

ok = ps.check_settings("192.168.68.66", "22E8AJ631404508", "ab12CD34", "8f:db" + "0" * 60)
check("settings: a home address, serial, code and fingerprint pass", ok["host"] == "192.168.68.66")
check("settings: a fingerprint's colons and case are tidied", ok["fingerprint"] == "8FDB" + "0" * 60)
for host, why in [("8.8.8.8", "a public address"), ("127.0.0.1", "loopback"), ("169.254.1.2", "link-local"),
                  ("0.0.0.0", "unspecified"), ("printer.local", "a name"), ("100.64.0.1", "a carrier's shared address"), ("192.0.2.1", "a documentation address"), ("192.168.1.300", "not an address"), ("", "empty")]:
    check("settings: refuses %s as Host" % why, raises(ps.SetupError, lambda: ps.check_settings(host, "22E8AJ631404508", "ab12CD34", PIN)))
check("settings: refuses a serial with other characters", raises(ps.SetupError, lambda: ps.check_settings("10.0.0.5", "22e8aj/31404508", "ab12CD34", PIN)))
check("settings: refuses a short access code", raises(ps.SetupError, lambda: ps.check_settings("10.0.0.5", "22E8AJ631404508", "ab1", PIN)))
check("settings: refuses an access code with spaces", raises(ps.SetupError, lambda: ps.check_settings("10.0.0.5", "22E8AJ631404508", "ab12 CD34", PIN)))
check("settings: refuses a short fingerprint", raises(ps.SetupError, lambda: ps.check_settings("10.0.0.5", "22E8AJ631404508", "ab12CD34", "8FDB")))
problem = raises(ps.SetupError, lambda: ps.check_settings("10.0.0.5", "22E8AJ631404508", "secretcode", "8FDB"))
check("settings: a refusal never repeats the access code", problem and "secretcode" not in str(problem))

secrets = os.path.join(work, "secrets.ini")
with open(secrets, "w", encoding="utf-8-sig", newline="") as handle:
    handle.write("; comment\r\n[Calendar]\r\nUser=me\r\nPassword=50%done\r\n\r\n[Printer]\r\nHost=192.168.68.66\r\nSerial=22E8AJ631404508\r\nAccessCode=ab12CD34\r\nFingerprint=" + PIN + "\r\n")
read = ps.read_settings(secrets)
check("settings: read from [Printer], past a BOM and another section's %", read["code"] == "ab12CD34" and read["fingerprint"] == PIN)
with open(secrets, "w", encoding="utf-8") as handle:
    handle.write("[Calendar]\nUser=me\n")
check("settings: no [Printer] says to add it", "Add the printer" in str(raises(ps.SetupError, lambda: ps.read_settings(secrets))))
check("settings: an unreadable file is a setup problem", raises(ps.SetupError, lambda: ps.read_settings(os.path.join(work, "missing.ini"))))

# ---- MQTT packets

check("mqtt: lengths encode as MQTT says", [ps.enc_len(n).hex() for n in (0, 127, 128, 16383, 16384)] == ["00", "7f", "8001", "ff7f", "808001"])
connect = ps.connect_packet("maestro-1", "ab12CD34")
check("mqtt: CONNECT is MQTT 3.1.1 with a user name, password and clean session", connect[0] == 0x10 and connect[2:10] == bytes([0, 4]) + b"MQTT" + bytes([4, 0xC2]))
check("mqtt: CONNECT signs in as bblp with the access code", connect.endswith(ps.enc_str("bblp") + ps.enc_str("ab12CD34")))
subscribe = ps.subscribe_packet("22E8AJ631404508")
check("mqtt: SUBSCRIBE asks for the printer's own reports at QoS 0", subscribe[0] == 0x82 and subscribe.endswith(ps.enc_str("device/22E8AJ631404508/report") + bytes([0])))
body = ps.enc_str("t/x") + b"{}"
check("mqtt: a QoS 0 PUBLISH reads as topic and payload", ps.publish_payload(0x30, body) == ("t/x", b"{}"))
check("mqtt: a QoS 1 PUBLISH skips its packet number", ps.publish_payload(0x32, ps.enc_str("t/x") + bytes([0, 7]) + b"{}") == ("t/x", b"{}"))


class Wire:
    """A socket that plays bytes, then times out."""

    def __init__(self, data):
        self.data = bytearray(data)
        self.sent = []
        self.cert = PIN_CERT
        self.closed = False

    def settimeout(self, value):
        pass

    def recv(self, n):
        if not self.data:
            raise socket.timeout()
        chunk = bytes(self.data[:n])
        del self.data[:n]
        return chunk

    def sendall(self, data):
        self.sent.append(bytes(data))

    def getpeercert(self, binary_form=False):
        return self.cert

    def close(self):
        self.closed = True

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


check("read: a packet and its body", ps.read_packet(Wire(bytes([0x20, 2, 0, 0])), 1) == (0x20, bytes([0, 0])))
check("read: nothing arriving is None", ps.read_packet(Wire(b""), 1) is None)
check("read: a length past four bytes is refused", raises(ConnectionError, lambda: ps.read_packet(Wire(bytes([0x30, 255, 255, 255, 255, 1])), 1)))
check("read: a packet over 1 MB is refused", raises(ConnectionError, lambda: ps.read_packet(Wire(bytes([0x30]) + ps.enc_len(2 << 20)), 1)))

# ---- what the module shows

idle = ps.summary(rows("printer-idle.jsonl")[0]["message"]["print"])
check("summary: the idle report is finished at 100%", idle["stage"] == "FINISH" and idle["percent"] == 100 and idle["remaining"] == 0)
check("summary: temperatures are whole degrees", all(isinstance(idle[key], int) for key in ("nozzle", "bed", "chamber")))
check("summary: the chamber comes from the device object", idle["chamber"] == 32)
check("summary: four AMS trays with their colors and types", [t["color"] for t in idle["trays"]] == ["FFFFFF", "9D2235", "000000", "3F8E43"] and {t["type"] for t in idle["trays"]} == {"PLA"})
check("summary: no tray is in use when idle", not any(t["active"] for t in idle["trays"]))
check("summary: what's left on each spool", [t["remain"] for t in idle["trays"]] == [92, 100, 27, 90])

known = {}
for row in rows("printer-printing.jsonl"):
    ps.merge(known, row["message"]["print"])
printing = ps.summary(known)
check("summary: the print's stage, step and layers", printing["stage"] == "PAUSE" and printing["step"] == 16 and (printing["layer"], printing["layers"]) == (50, 120))
check("summary: an HMS error as its code", printing["errors"] == ["0700_8000_0001_0001"])
check("summary: the tray in use", [t["slot"] for t in printing["trays"] if t["active"]] == [1])
check("summary: the job's name", printing["job"] == "Calibration cube")

odd = ps.summary({"gcode_state": "<b>", "mc_percent": "150", "nozzle_temper": float("nan"), "layer_num": "x", "subtask_name": 5,
                  "hms": [{"attr": -1, "code": 2}, "x", {"attr": 0x0300_0100, "code": 0x0001_0007}], "print_error": 0x0500_C010,
                  "ams": {"tray_now": "0", "ams": [{"id": "0", "tray": [{"id": "0", "tray_color": "red", "tray_type": "PLA" * 20}]}]}})
check("summary: a stage that isn't a plain word is dropped", odd["stage"] == "")
check("summary: numbers out of range or unreadable are None", odd["percent"] is None and odd["nozzle"] is None and odd["layer"] is None)
check("summary: a job that isn't text is empty", odd["job"] == "")
check("summary: unreadable HMS entries are skipped; print_error joins them", odd["errors"] == ["0300_0100_0001_0007", "0500_C010"])
check("summary: a color that isn't hex is empty, a long type is cut", odd["trays"][0]["color"] == "" and len(odd["trays"][0]["type"]) == 16)
check("summary: a packed chamber reading keeps its low half", ps.chamber({"device": {"ctc": {"info": {"temp": (55 << 16) | 31}}}}) == 31)

partial = {"a": {"b": 1, "c": 2}, "d": 1}
ps.merge(partial, {"a": {"b": 5}, "e": [1]})
check("merge: a partial report keeps what it doesn't mention", partial == {"a": {"b": 5, "c": 2}, "d": 1, "e": [1]})

check("report: another topic is ignored", not ps.handle_report({}, "device/OTHER/report", b'{"print":{}}', "22E8AJ631404508"))
check("report: a payload that isn't JSON is ignored", not ps.handle_report({}, "device/X/report", b"{", "X"))
check("report: a message without print is ignored", not ps.handle_report({}, "device/X/report", b'{"info":{}}', "X"))

# ---- the status file

out = os.path.join(work, "printer-status.json")
status = ps.StatusFile(out)
read_back = lambda: json.load(open(out, encoding="utf-8"))
check("file: the first state is written", status.set("connecting", now=100.0) and read_back()["state"] == "connecting")
check("file: the same state again isn't", not status.set("connecting", now=100.5))
check("file: a new state is written at once", status.set("connected", "", {"stage": "RUNNING", "nozzle": 200}, now=100.6))
check("file: a reading within two seconds waits", not status.set("connected", "", {"stage": "RUNNING", "nozzle": 201}, now=101.0) and read_back()["print"]["nozzle"] == 200)
check("file: it's written once two seconds have passed", status.flush(now=102.7) and read_back()["print"]["nozzle"] == 201)
check("file: a change of stage is written at once", status.set("connected", "", {"stage": "PAUSE", "nozzle": 201}, now=102.8) and read_back()["print"]["stage"] == "PAUSE")
check("file: written whole, with no temporary left", not os.path.exists(out + ".tmp") and read_back()["format"] == 1)

# ---- the connection, against a stand-in printer


class Alive:
    def __init__(self, beats):
        self.beats = beats

    def alive(self):
        self.beats -= 1
        return self.beats >= 0


def publish(topic, payload):
    body = ps.enc_str(topic) + payload
    return bytes([0x30]) + ps.enc_len(len(body)) + body


def connect_to(wire, beats=20):
    made = {}

    class Context:
        def __init__(self, protocol):
            self.check_hostname = True
            self.verify_mode = None

        def wrap_socket(self, raw, server_hostname):
            made["hostname"] = server_hostname
            return wire

    real = (ps.socket.create_connection, ps.ssl.SSLContext)
    ps.socket.create_connection = lambda address, timeout: made.setdefault("address", address) and Wire(b"")
    ps.ssl.SSLContext = Context
    status = ps.StatusFile(os.path.join(work, "live.json"))
    try:
        error = raises(Exception, lambda: ps.listen(SETTINGS, status, Alive(beats)))
    finally:
        ps.socket.create_connection, ps.ssl.SSLContext = real
    return made, status, error


report = json.dumps({"print": rows("printer-idle.jsonl")[0]["message"]["print"]}).encode()
wire = Wire(bytes([0x20, 2, 0, 0]) + bytes([0x90, 3, 0, 1, 0]) + publish("device/22E8AJ631404508/report", report))
made, status, error = connect_to(wire)
check("live: connects to the printer's address on 8883", made.get("address") == ("192.168.68.66", 8883))
check("live: ends without an error when Maestro is gone", error is None)
check("live: a report becomes the module's state", status.written and status.written["state"] == "connected" and status.written["print"]["stage"] == "FINISH")
check("live: sends only CONNECT then SUBSCRIBE", [packet[0] for packet in wire.sent] == [0x10, 0x82])

wire = Wire(bytes([0x20, 2, 0, 0]))
wire.cert = b"someone else"
made, status, error = connect_to(wire)
check("live: another certificate is refused", isinstance(error, ps.Refused) and error.state == "certificate")
check("live: and nothing at all is sent to it", wire.sent == [])

wire = Wire(bytes([0x20, 2, 0, 5]))
made, status, error = connect_to(wire)
check("live: a refused access code says so, without trying again", isinstance(error, ps.Refused) and error.state == "refused" and "AccessCode" in str(error))
check("live: the refusal doesn't repeat the code", "ab12CD34" not in str(error))

wire = Wire(bytes([0x20, 2, 0, 0]) + bytes([0x90, 3, 0, 1, 0x80]))
made, status, error = connect_to(wire)
check("live: a refused subscription says so", isinstance(error, ps.Refused) and error.state == "refused")

wire = Wire(b"")
made, status, error = connect_to(wire)
check("live: no answer to the sign-in is a connection failure", isinstance(error, ConnectionError))

source = open(os.path.join(HERE, "..", "lib", "printer_status.py"), encoding="utf-8").read()
check("never publishes: no PUBLISH packet is ever built", "packet(0x3" not in source and "packet(48" not in source)

# ---- replay, and Maestro still running

replayed = os.path.join(work, "replay.json")
code = ps.main(["--replay", os.path.join(fixtures, "printer-printing.jsonl"), "--out", replayed, "--parent", str(os.getpid()), "--speed", "0", "--then-exit"])
final = json.load(open(replayed, encoding="utf-8"))
check("replay: plays a recording to its end", code == 0 and final["state"] == "connected" and final["print"]["stage"] == "PAUSE")
check("replay: no secrets are needed", final["print"]["errors"] == ["0700_8000_0001_0001"])

check("parent: this process is alive", ps.Wanted(os.getpid()).alive())
child = subprocess.Popen([sys.executable, "-I", "-c", "pass"])
child.wait()
check("parent: a process that ended isn't", not ps.Wanted(child.pid).alive())
lease = os.path.join(work, "lease")
open(lease, "w").close()
check("lease: a file just touched keeps it wanted", ps.Wanted(os.getpid(), lease).alive())
os.utime(lease, (os.path.getatime(lease), os.path.getmtime(lease) - ps.LEASE - 1))
check("lease: one untouched past the limit doesn't", not ps.Wanted(os.getpid(), lease).alive())
check("lease: a missing file doesn't", not ps.Wanted(os.getpid(), os.path.join(work, "no-lease")).alive())
code = ps.main(["--secrets", os.path.join(work, "missing.ini"), "--out", os.path.join(work, "nosetup.json"), "--parent", str(os.getpid())])
check("setup: without settings the helper says so and stops", code == 2 and json.load(open(os.path.join(work, "nosetup.json"), encoding="utf-8"))["state"] == "notSetUp")

# ---- 2.15.0's fuller module: the extra fields, named colors, freshness, one helper

check("fans: 0 to 15, to the nearest 10%", [ps.fan(v) for v in (0, 15, 14, 12, 7, "14")] == [0, 100, 90, 80, 50, 90] and ps.fan(16) is None and ps.fan("x") is None)
check("wifi: -33dBm reads as -33", ps.wifi("-33dBm") == -33 and ps.wifi("33dBm") is None and ps.wifi("strong") is None and ps.wifi(None) is None)
extra = ps.summary(rows("printer-idle.jsonl")[0]["message"]["print"])
check("summary: speed, plate, nozzle, light and Wi-Fi", (extra["speed"], extra["speedPercent"], extra["plate"], extra["plates"], extra["nozzleSize"], extra["light"], extra["wifi"]) == (2, 100, 1, 1, 0.4, "on", -33))
check("summary: the fans as percentages", extra["fans"] == {"part": 90, "aux": 80, "chamber": 80})
check("summary: the AMS's humidity and temperature", extra["ams"] == {"humidity": 31, "temperature": 32})
check("summary: grams left from each spool's weight", [t["grams"] for t in extra["trays"]] == [920, 1000, 270, 900])
check("summary: meters left from each spool's length", [t["meters"] for t in extra["trays"]] == [304, 330, 89, 297])
odd_spool = {"ams": {"ams": [{"id": "0", "tray": [{"id": "0", "remain": 50, "total_len": "far"}, {"id": "1", "remain": 50, "total_len": 9000000}, {"id": "2", "remain": -1, "total_len": 330000}]}]}}
check("summary: an odd length, or no amount left, gives no meters", [t["meters"] for t in ps.summary(odd_spool)["trays"]] == [None, None, None])
check("summary: no names without a table", all(t["colorName"] == "" for t in extra["trays"]))
odd = ps.summary({"spd_lvl": 9, "spd_mag": "fast", "cooling_fan_speed": "99", "nozzle_diameter": "huge", "wifi_signal": "-500dBm", "lights_report": [{"node": "chamber_light", "mode": "<b>"}], "ams": {"ams": ["x"]}})
check("summary: odd extra fields are left empty", odd["speed"] is None and odd["speedPercent"] is None and odd["fans"]["part"] is None and odd["nozzleSize"] is None and odd["wifi"] is None and odd["light"] == "" and odd["ams"] is None)

table = os.path.join(work, "colors.json")
with open(table, "w", encoding="utf-8") as handle:
    json.dump({"data": [
        {"fila_id": "GFA00", "fila_color": ["#FFFFFFFF"], "fila_color_name": {"en": "Jade White", "de": "Jadeweiss"}},
        {"fila_id": "GFA00", "fila_color": ["#9D2235FF"], "fila_color_name": {"en": "Maroon Red"}},
        {"fila_id": "GFA00", "fila_color": ["#000000FF"], "fila_color_name": {"en": "Black"}},
        {"fila_id": "GFA00", "fila_color": ["#000000FF"], "fila_color_name": {"en": "Charcoal"}},
        {"fila_id": "GFA00", "fila_color": ["#3F8E43FF", "#FFFFFFFF"], "fila_color_name": {"en": "Two-tone"}},
        {"fila_id": "GFA00", "fila_color": ["#3F8E43FF"], "fila_color_name": {"en": "Bad" + chr(7) + "name"}},
        {"fila_id": "../x", "fila_color": ["#8E9089FF"], "fila_color_name": {"en": "Gray"}},
        "not an entry"]}, handle)
names = ps.load_color_names([os.path.join(work, "missing.json"), table])
check("colors: single colors named, from the first table that reads", names.get(("GFA00", "#FFFFFFFF")) == "Jade White" and names.get(("GFA00", "#9D2235FF")) == "Maroon Red")
check("colors: a pair named twice is left out", ("GFA00", "#000000FF") not in names)
check("colors: several colors, unprintable names and odd ids are left out", len(names) == 2)
check("colors: no table at all names nothing", ps.load_color_names([os.path.join(work, "missing.json")]) == {})
limit, ps.TABLE_LIMIT = ps.TABLE_LIMIT, 10
check("colors: a table over the size limit isn't read", ps.load_color_names([table]) == {})
ps.TABLE_LIMIT = limit
named = ps.summary(rows("printer-idle.jsonl")[0]["message"]["print"], names)
check("colors: trays named by material and color", [t["colorName"] for t in named["trays"]] == ["Jade White", "Maroon Red", "", ""])

# The model, from Bambu Studio's printer definitions by the serial's first three characters.
printers = os.path.join(work, "printers")
os.makedirs(printers)
for name, body in {"N7.json": {"00.00.00.00": {"display_name": "Bambu Lab P2S", "sn_prefix": "22E", "model_id": "N7"}},
                   "C12.json": {"00.00.00.00": {"display_name": "Bambu Lab P1S", "sn_prefix": "01P"}},
                   "X.json": {"00.00.00.00": {"display_name": "<b>Odd</b>", "sn_prefix": "99Z"}},
                   "L.json": {"00.00.00.00": {"display_name": "Bambu Lab " + "Long" * 10, "sn_prefix": "88L"}}}.items():
    with open(os.path.join(printers, name), "w", encoding="utf-8") as handle:
        json.dump(body, handle)
with open(os.path.join(printers, "broken.json"), "w", encoding="utf-8") as handle:
    handle.write("{not json")
check("model: named by the serial's first three characters", ps.model_name("22E8AJ631404508", [printers]) == "P2S" and ps.model_name("01P00A000000000", [printers]) == "P1S")
check("model: an unknown serial, markup or a name too long names nothing", [ps.model_name(serial, [printers]) for serial in ("00M0000000", "99Z0000000", "88L0000000")] == ["", "", ""])
check("model: no definitions, or no serial, names nothing", ps.model_name("22E8AJ631404508", [os.path.join(work, "none")]) == "" and ps.model_name("", [printers]) == "" and ps.model_name(None, [printers]) == "")
definition_limit, ps.DEFINITION_LIMIT = ps.DEFINITION_LIMIT, 10
check("model: a definition over the size limit isn't read", ps.model_name("22E8AJ631404508", [printers]) == "")
ps.DEFINITION_LIMIT = definition_limit
modeled = ps.StatusFile(os.path.join(work, "model.json"))
modeled.model = "P2S"
modeled.set("connecting", now=100.0)
check("model: the file names it", read_json(modeled.path)["model"] == "P2S")

beat = ps.StatusFile(os.path.join(work, "beat.json"))
beat.set("connected", "", {"stage": "RUNNING"}, now=100.0, heard=1111)
check("freshness: the file says when the printer was last heard", read_json(beat.path)["heard"] == 1111)
check("freshness: unchanged, it isn't written again before the heartbeat", not beat.set("connected", "", {"stage": "RUNNING"}, now=110.0, heard=2222) and read_json(beat.path)["heard"] == 1111)
check("freshness: after the heartbeat it's written again, with the new time", beat.flush(now=100.0 + ps.HEARTBEAT) and read_json(beat.path)["heard"] == 2222)
beat.set("unreachable", "gone", {"stage": "RUNNING"}, now=200.0)
check("freshness: a printer not answering isn't written again for the heartbeat", not beat.flush(now=300.0))


class UntilState:
    def __init__(self, status, state):
        self.status, self.state = status, state

    def alive(self):
        return not self.status.written or self.status.written["state"] != self.state


printer_secrets = os.path.join(work, "printer-secrets.ini")
with open(printer_secrets, "w", encoding="utf-8") as handle:
    handle.write("[Printer]\nHost=192.168.68.66\nSerial=22E8AJ631404508\nAccessCode=ab12CD34\nFingerprint=" + PIN + "\n")


def gone(settings, status, wanted, names=None):
    status.set("connected", "", {"stage": "RUNNING", "percent": 40}, heard=3333)
    raise ConnectionError("the printer stopped reporting")


real_listen, real_waits = ps.listen, ps.RETRY_WAITS
ps.listen, ps.RETRY_WAITS = gone, (0,)
lost = ps.StatusFile(os.path.join(work, "lost.json"))
try:
    ps.run_live(types.SimpleNamespace(secrets=printer_secrets, colors=table, printers=printers), lost, UntilState(lost, "unreachable"))
finally:
    ps.listen, ps.RETRY_WAITS = real_listen, real_waits
on_disk = read_json(lost.path)
check("lost: a printer that stops answering keeps its last print, and when it was heard", on_disk["state"] == "unreachable" and on_disk["print"]["percent"] == 40 and on_disk["heard"] == 3333)
check("lost: the message names the address and what to check", "192.168.68.66" in on_disk["message"] and "Host under [Printer]" in on_disk["message"])
check("model: a live run names it from the definitions", on_disk["model"] == "P2S")

silent, ps.SILENT_LIMIT = ps.SILENT_LIMIT, -1.0
made, status, error = connect_to(Wire(bytes([0x20, 2, 0, 0])))
ps.SILENT_LIMIT = silent
check("lost: a printer that goes quiet is a connection failure", isinstance(error, ConnectionError) and "stopped reporting" in str(error))

quiet, ps.SILENT_LIMIT = ps.SILENT_LIMIT, 0.2
ended = ps.StatusFile(os.path.join(work, "ended.json"))
try:
    ps.run_replay(types.SimpleNamespace(replay=os.path.join(fixtures, "printer-printing.jsonl"), speed=0, then_exit=False, colors=table), ended, UntilState(ended, "unreachable"))
finally:
    ps.SILENT_LIMIT = quiet
ended_disk = read_json(ended.path)
check("replay: at its end the printer goes quiet, keeping its last print", ended_disk["state"] == "unreachable" and ended_disk["print"]["stage"] == "PAUSE")

first = os.path.join(work, "only.json")
holder = ps.OnlyOne(first)
code = ps.main(["--replay", os.path.join(fixtures, "printer-printing.jsonl"), "--out", first, "--parent", str(os.getpid()), "--speed", "0", "--then-exit"])
check("one helper: a second for the same file exits at once, writing nothing", holder.first and code == 4 and not os.path.exists(first))

real_replay = ps.run_replay
ps.run_replay = lambda args, status, wanted: int("not a number")
broken = os.path.join(work, "broken.json")
try:
    code = ps.main(["--replay", "x", "--out", broken, "--parent", str(os.getpid())])
finally:
    ps.run_replay = real_replay
broken_disk = read_json(broken)
check("fault: the helper says what stopped it, and where", code == 1 and broken_disk["state"] == "failed" and re.search(r"ValueError, line \d+", broken_disk["message"]))
failed = [name for name, passed in results if not passed]
print("PASS %d FAIL %d" % (len(results) - len(failed), len(failed)))
for name in failed:
    print("FAIL: " + name)
sys.exit(1 if failed else 0)
