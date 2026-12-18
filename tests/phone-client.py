"""What iOS asks of a calendar account, asked of the iPhone's server (2.18.0).

Run by phone-buttons.tests.ahk, against a server on 127.0.0.1 whose certificate
is for the address it was paired with, trusting the pairing's authority alone.
Prints "ok <check>" or "FAIL <check>: <what came back>" for each.
  python phone-client.py <ca.cer> <address> <port> <password> [<old password>|sync[:<calendar>]|delete|make|refuse]
With an old password, only signs in with each; "sync" only collects the trial
calendar (or the one named), as iOS does when it has something new, and
"delete" only deletes the event named trial-2 from it. "make" makes what iOS
makes, named as iOS names them: a calendar with an event, which it collects,
and a Reminders list that holds tasks alone, with a task. "refuse" sends changes
the server refuses: to an event that changed here since the iPhone had it, and
to one that's gone; and adds an event twice, as after an answer that was lost.
"""
import base64
import http.client
import re
import ssl
import sys

ca, address, port, password = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
old = sys.argv[5] if len(sys.argv) > 5 else ""
context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
context.verify_flags |= ssl.VERIFY_X509_STRICT
with open(ca, "rb") as file:
    context.load_verify_locations(cadata=file.read())


class Paired(http.client.HTTPSConnection):
    """Connects to loopback, and checks the certificate against a name of its own."""

    name = address

    def connect(self):
        http.client.HTTPConnection.connect(self)
        self.sock = context.wrap_socket(self.sock, server_hostname=self.name)


def ask(method, path, body="", word=password, **headers):
    link = Paired("127.0.0.1", port, timeout=15)
    send = {"Host": f"{address}:5240", "Content-Type": "application/xml; charset=utf-8"}
    if word:
        send["Authorization"] = "Basic " + base64.b64encode(f"maestro:{word}".encode()).decode()
    send.update({name.replace("_", "-"): value for name, value in headers.items()})
    link.request(method, path, body.encode(), send)
    answer = link.getresponse()
    text = answer.read().decode("utf-8", "replace")
    link.close()
    return answer.status, text, dict(answer.getheaders())


def check(name, good, saw):
    print(f"ok {name}" if good else f"FAIL {name}: {saw}")


def find(*names):
    props = "".join(f"<{name}/>" for name in names)
    return f'<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>{props}</d:prop></d:propfind>'


def changes(token):
    return ('<?xml version="1.0"?><d:sync-collection xmlns:d="DAV:">'
            f"<d:sync-token>{token}</d:sync-token><d:sync-level>1</d:sync-level><d:prop><d:getetag/></d:prop></d:sync-collection>")


FAMILY, REMINDERS = "F090856E-B371-4B6E-A450-CFEA396920EB", "0C8D3F2A-5E61-4B7C-9A42-7D1E2B6C8F90"


def holding(name, kind):
    return ('<?xml version="1.0"?><c:mkcalendar xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:set><d:prop>'
            f'<d:displayname>{name}</d:displayname><c:supported-calendar-component-set><c:comp name="{kind}"/></c:supported-calendar-component-set>'
            "</d:prop></d:set></c:mkcalendar>")


if old == "make":
    status, text, _ = ask("MKCALENDAR", f"/maestro/{FAMILY}/", holding("Family", "VEVENT"))
    check("it makes a calendar named in capitals", status == 201, status)
    item = "\r\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Apple Inc.//iOS//EN", "BEGIN:VEVENT", "UID:FAMILY-1", "DTSTAMP:20261214T150000Z",
                        "DTSTART:20261216T150000Z", "DTEND:20261216T160000Z", "SUMMARY:Family", "END:VEVENT", "END:VCALENDAR", ""])
    status, text, _ = ask("PUT", f"/maestro/{FAMILY}/FAMILY-1.ics", item, Content_Type="text/calendar; charset=utf-8", If_None_Match="*")
    check("with an event", status == 201, status)
    status, text, _ = ask("MKCALENDAR", f"/maestro/{REMINDERS}/", holding("Reminders", "VTODO"))
    check("and a Reminders list", status == 201, status)
    task = "\r\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Apple Inc.//iOS//EN", "BEGIN:VTODO", "UID:TASK-1", "DTSTAMP:20261214T150000Z",
                        "SUMMARY:Milk", "END:VTODO", "END:VCALENDAR", ""])
    status, text, _ = ask("PUT", f"/maestro/{REMINDERS}/TASK-1.ics", task, Content_Type="text/calendar; charset=utf-8", If_None_Match="*")
    check("with a task", status == 201, status)
    status, text, _ = ask("REPORT", f"/maestro/{FAMILY}/", changes(""), Depth="1")
    check("it collects the calendar", status == 207 and "FAMILY-1.ics" in text, status)
    sys.exit()
if old == "refuse":
    def lesson(uid, title):
        return "\r\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Apple Inc.//iOS//EN", "BEGIN:VEVENT", f"UID:{uid}", "DTSTAMP:20261214T150000Z",
                            "DTSTART:20261218T150000Z", "DTEND:20261218T160000Z", f"SUMMARY:{title}", "END:VEVENT", "END:VCALENDAR", ""])
    kind = {"Content_Type": "text/calendar; charset=utf-8"}
    status, text, _ = ask("PUT", "/maestro/trial/lesson.ics", lesson("lesson", "Lesson\\, as Maestro has it"), **kind)
    check("an event both have", status in (201, 204), status)
    status, text, _ = ask("PUT", "/maestro/trial/lesson.ics", lesson("lesson", "Lesson"), If_None_Match="*", **kind)
    check("adding it again is refused", status == 412, status)
    status, text, _ = ask("PUT", "/maestro/trial/gone.ics", lesson("gone", "Gone"), If_Match='"0"', **kind)
    check("so is a change to an event that's gone", status == 412, status)
    status, text, _ = ask("PUT", "/maestro/trial/lesson.ics", lesson("lesson", "Lesson on the iPhone"), If_Match='"0"', **kind)
    check("and to one that changed since", status == 412, status)
    status, text, _ = ask("REPORT", "/maestro/trial/", changes(""), Depth="1")
    check("it collects the calendar", status == 207, status)
    sys.exit()
if old.startswith("sync"):
    calendar = old.partition(":")[2] or "trial"
    status, text, _ = ask("REPORT", f"/maestro/{calendar}/", changes(""), Depth="1")
    check("it collects the calendar", status == 207, status)
    sys.exit()
if old == "delete":
    status, text, _ = ask("DELETE", "/maestro/trial/trial-2.ics")
    check("an event is deleted", status in (200, 204), status)
    sys.exit()

status, text, _ = ask("PROPFIND", "/maestro/", find("d:displayname"), Depth="0")
check("the password in the window signs in", status == 207, status)
if old:
    status, text, _ = ask("PROPFIND", "/maestro/", find("d:displayname"), word=old, Depth="0")
    check("the one before it doesn't", status == 401, status)
    sys.exit()

status, text, headers = ask("PROPFIND", "/maestro/", find("d:displayname"), word="", Depth="0")
check("nothing is told without a sign-in", status == 401 and "basic" in headers.get("WWW-Authenticate", "").lower(), status)
Paired.name = "192.168.255.254" if address != "192.168.255.254" else "192.168.255.253"
try:
    check("its certificate is for no other address", False, ask("OPTIONS", "/maestro/")[0])
except ssl.SSLCertVerificationError:
    check("its certificate is for no other address", True, "")
Paired.name = address
status, text, headers = ask("OPTIONS", "/maestro/")
check("it says it keeps calendars", status == 200 and "calendar-access" in headers.get("DAV", ""), (status, headers.get("DAV")))
for path in ("/maestro/", "/"):
    status, text, _ = ask("PROPFIND", path, find("d:current-user-principal"), Depth="0")
    who = re.search(r"current-user-principal>\s*<[^>]*href>([^<]+)", text)
    check(f"the account is found from {path}", status == 207 and who and who[1] == "/maestro/", (status, who and who[1]))
status, text, headers = ask("PROPFIND", "/.well-known/caldav", find("d:current-user-principal"), Depth="0")
check("the address iOS tries by itself leads to it", status in (301, 302, 307, 308) and headers.get("Location") == "/", (status, headers.get("Location")))
status, text, _ = ask("PROPFIND", "/maestro/", find("c:calendar-home-set"), Depth="0")
check("its calendars are found", status == 207 and "/maestro/" in text.split("calendar-home-set", 1)[-1], status)
status, text, _ = ask("MKCALENDAR", "/maestro/trial/", '<?xml version="1.0"?><c:mkcalendar xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">'
                      "<d:set><d:prop><d:displayname>Trial</d:displayname></d:prop></d:set></c:mkcalendar>")
check("a calendar to try", status == 201, status)
status, text, _ = ask("PROPFIND", "/maestro/", find("d:resourcetype", "d:displayname"), Depth="1")
check("it's listed", status == 207 and "/maestro/trial/" in text, status)
event = "\r\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Apple Inc.//iOS//EN", "BEGIN:VEVENT", "UID:trial-1", "DTSTAMP:20261213T150000Z",
                     "DTSTART:20261214T150000Z", "DTEND:20261214T160000Z", "SUMMARY:Trial", "END:VEVENT", "END:VCALENDAR", ""])
status, text, _ = ask("PUT", "/maestro/trial/trial-1.ics", event, Content_Type="text/calendar; charset=utf-8", If_None_Match="*")
check("an event is added", status == 201, status)
status, text, _ = ask("REPORT", "/maestro/trial/", changes(""), Depth="1")
token = re.search(r"sync-token>([^<]+)<", text)
check("a sync finds it", status == 207 and "trial-1.ics" in text and token, status)
status, text, _ = ask("DELETE", "/maestro/trial/trial-1.ics")
check("it's deleted", status in (200, 204), status)
status, text, _ = ask("REPORT", "/maestro/trial/", changes(token[1] if token else ""), Depth="1")
check("the next sync says so", status == 207 and "404" in text, status)
status, text, _ = ask("DELETE", "/maestro/trial/")
check("a whole calendar can't be deleted", status == 403, status)
status, text, _ = ask("PROPFIND", "/someone/", find("d:displayname"), Depth="0")
check("nor another account read", status == 403, status)
