"use strict";

// Preferences › iPhone Sync (2.18.0). Maestro says how sync stands: briefly
// when it changes, and in full when this asks, as Preferences opens, every 30 s
// while it shows, and after each request. MaestroPhoneSync (phonesync.js)
// decides the words; this puts them on screen as text. The page sends only two
// addresses, on or off, and which button was pressed: never a path, a command
// or a password. The password is shown once, by Maestro, in a window of its own.
let phoneSyncState = null;
let phoneSyncTimer = null;
let phonePcAddressChosen = false;   // this PC's address picked by hand, not the default
let phoneSyncProblem = "";          // why the last request didn't work, until the next
let phoneDismissing = false;        // Dismiss was pressed in Refused Changes, and Maestro hasn't answered
let phoneRefusedFrom = null;        // what had the focus as Refused Changes opened

function phoneSyncShowing() {
    return $("settings").classList.contains("active") && pageSeen();
}

function syncPhoneSyncView() {
    if (phoneSyncShowing()) {
        if (phoneSyncTimer !== null) return;
        send("GetPhoneSync");
        phoneSyncTimer = setInterval(() => send("GetPhoneSync"), 30000);
    } else if (phoneSyncTimer !== null) {
        clearInterval(phoneSyncTimer);
        phoneSyncTimer = null;
    }
}

// A brief message keeps what the last full one said about the firewall, the
// log and this PC's addresses, and asks for the rest while the module shows.
function receivePhoneSync(data) {
    phoneSyncState = data.full === true || phoneSyncState === null ? data : { ...phoneSyncState, ...data };
    renderPhoneSync();
    renderPhoneWaiting();
    renderTopStatus();
    if (data.full !== true && phoneSyncShowing()) send("GetPhoneSync");
}

// What came of a request. A notice goes after a few seconds, so what went wrong
// stays in the module until the next request; it's a notice too only when
// Preferences isn't showing. Why Dismiss didn't work is said beside it.
function receivePhoneSyncAnswer(data) {
    const message = typeof data.message === "string" ? data.message.slice(0, 300) : "";
    if (phoneDismissing && data.ok !== true) {
        phoneDismissing = false;
        $("phoneRefusedProblem").textContent = message;
        return;
    }
    phoneSyncProblem = data.ok === true ? "" : message;
    renderPhoneSync();
    if (message && (data.ok === true || !phoneSyncShowing())) showNotice(message);
}

function requestPhoneSync(type, payload) {
    phoneSyncProblem = "";
    $("phoneProblem").hidden = true;
    send(type, payload);
}

// For the attention list (app.js).
globalThis.phoneSyncAttention = () => MaestroPhoneSync.attention(phoneSyncState);

function setTone(node, tone) {
    node.classList.toggle("is-gold", tone === "gold");
    node.classList.toggle("is-burgundy", tone === "burgundy");
}

function renderPhoneSync() {
    const sync = MaestroPhoneSync.clean(phoneSyncState);
    const loaded = phoneSyncState !== null;
    const unavailable = !loaded || sync.installed ? "" : "The calendar server isn't installed. Run tools\\Install-Radicale.ps1, then reload Maestro.";
    const usable = loaded && !unavailable;
    if (loaded) $("phoneNote").textContent = unavailable;
    $("phoneNote").hidden = loaded && !unavailable;
    $("phoneIntro").hidden = usable && sync.paired;
    $("phonePairForm").hidden = !usable || sync.paired;
    $("phonePaired").hidden = !usable || !sync.paired;
    $("phoneLeftover").hidden = !usable || sync.paired || sync.firewall?.rule !== "leftover";
    $("phoneRemoveRule").disabled = sync.changingFirewall;
    $("phoneProblem").textContent = phoneSyncProblem;
    $("phoneProblem").hidden = !usable || !phoneSyncProblem;
    renderPhoneRefused();
    if (!usable || !sync.paired) togglePhoneFingerprint(false);
    if (!usable) return;
    if (sync.paired) renderPhonePaired(sync);
    else renderPhonePairForm(sync);
}

function renderPhonePairForm(sync) {
    const select = $("phonePcAddress");
    const chosen = select.value;
    const phone = $("phoneAddress").value.trim();
    select.replaceChildren(...sync.addresses.map(ip => new Option(ip, ip)));
    // The default follows the iPhone's address until one is picked by hand.
    select.value = phonePcAddressChosen && sync.addresses.includes(chosen) ? chosen : MaestroPhoneSync.defaultAddress(sync.addresses, phone);
    select.disabled = sync.pairing || !sync.addresses.length;
    select.hidden = sync.addresses.length === 1;      // nothing to choose
    $("phonePcOnly").textContent = sync.addresses.length === 1 ? sync.addresses[0] : "";
    $("phonePcOnly").hidden = !select.hidden;
    $("phoneAddress").disabled = sync.pairing;
    const problem = MaestroPhoneSync.pairProblem(phone, select.value);
    // Until something is typed, the hint asks for the address and says what it
    // needs; then what's wrong with it, if anything.
    const wrong = phone !== "" && problem !== "";
    const reserve = "Reserve it on the router first, with the iPhone's Private Wi-Fi Address set to Fixed.";
    $("phoneAddressHint").textContent = wrong ? problem : phone ? reserve : `${problem} ${reserve}`;
    setTone($("phoneAddressHint"), wrong ? "gold" : "");
    $("phonePair").textContent = sync.pairing ? "Pairing…" : "Pair";
    $("phonePair").disabled = sync.pairing || problem !== "";
}

function renderPhonePaired(sync) {
    const now = new Date();
    const enabled = $("phoneEnabled");
    enabled.checked = sync.enabled;
    // On only once the firewall is ready; off always.
    enabled.disabled = sync.pairing || (!sync.enabled && sync.firewall?.state !== "ready");
    const state = MaestroPhoneSync.describeState(phoneSyncState, now);
    $("phoneState").textContent = state.text;
    setTone($("phoneState"), state.tone);

    $("phoneServer").textContent = MaestroPhoneSync.serverUrl(phoneSyncState);
    $("phoneUser").textContent = sync.user;
    $("phoneWhere").textContent = sync.networkName ? `${sync.phone}, on ${sync.networkName}` : sync.phone;
    const certificate = MaestroPhoneSync.describeCertificate(phoneSyncState);
    $("phoneCertificateText").textContent = certificate.text;
    setTone($("phoneCertificateText"), certificate.tone);
    $("phoneFingerprint").replaceChildren(...MaestroPhoneSync.fingerprintLines(sync.fingerprint).map(line => element("span", "", line)));

    const refusals = MaestroPhoneSync.describeRefusals(phoneSyncState, now);
    $("phoneRefusals").textContent = refusals;
    $("phoneRefusals").hidden = !refusals;

    const firewall = MaestroPhoneSync.describeFirewall(phoneSyncState);
    $("phoneFirewall").textContent = firewall.text;
    setTone($("phoneFirewall"), firewall.tone);
    $("phoneFirewallButton").textContent = firewall.button;
    $("phoneFirewallButton").hidden = !firewall.button;
    $("phoneFirewallButton").disabled = sync.changingFirewall;
    $("phoneRepair").disabled = sync.pairing;
    $("phoneForget").disabled = sync.pairing;
}

// The changes the server refused, each by its event, in a dialog of their own:
// the module only has the button that opens it, in its heading row. Preferences
// balances its modules over columns, so one that grew as a change was refused,
// and shrank at Dismiss, moved the others, some to another column. Open, the
// dialog stays as it was opened, so nothing moves under the pointer, until
// Maestro answers Dismiss.
function renderPhoneRefused() {
    const refused = MaestroPhoneSync.describeRefused(phoneSyncState, new Date());
    $("phoneRefusedOpen").textContent = refused?.open ?? "";
    $("phoneRefusedOpen").title = refused?.title ?? "";
    $("phoneRefusedOpen").hidden = !refused;
    if (!refused) return togglePhoneRefused(false);
    if (!$("phoneRefusedDialog").hidden && !phoneDismissing) return;
    phoneDismissing = false;
    $("phoneRefusedText").textContent = refused.advice;
    $("phoneRefusedList").replaceChildren(...refused.items.map(item => {
        const row = element("li", "");
        row.append(element("strong", "", item.title), element("small", "", item.detail));
        return row;
    }));
    if (refused.more) $("phoneRefusedList").append(element("li", "", refused.more));
    $("phoneRefusedDismiss").dataset.key = refused.key;
}

// Closed, the focus goes back to what opened it, or, with that gone, to what's
// nearest to it; the page isn't scrolled to it.
function togglePhoneRefused(open) {
    const dialog = $("phoneRefusedDialog");
    if (dialog.hidden === !open || (open && $("phoneRefusedOpen").hidden)) return;
    phoneDismissing = false;
    $("phoneRefusedProblem").textContent = "";
    if (open) {
        renderPhoneRefused();
        phoneRefusedFrom = document.activeElement;
        dialog.hidden = false;
        $("phoneRefusedList").scrollTop = 0;
        $("phoneRefused").focus();
        return;
    }
    dialog.hidden = true;
    const places = [phoneRefusedFrom, $("phoneRefusedOpen"), $("phoneEnabled"), $("attentionButton"), document.querySelector(".sidebar .nav.active")];
    places.find(node => node?.isConnected && node !== document.body && node.checkVisibility() && !node.disabled)?.focus({ preventScroll: true });
    phoneRefusedFrom = null;
}

// The fingerprint is for installing the certificate (the password's window
// shows it then too). Its four lines in the module moved the others, as the
// refused changes did, so it's in a dialog.
function togglePhoneFingerprint(open) {
    const dialog = $("phoneFingerprintDialog");
    if (dialog.hidden === !open) return;
    dialog.hidden = !open;
    $(open ? "phoneFingerprintBox" : "phoneFingerprintOpen").focus({ preventScroll: true });
}

// ---- requests

function sendPhonePairing() {
    const phone = $("phoneAddress").value.trim();
    const address = $("phonePcAddress").value;
    if (MaestroPhoneSync.pairProblem(phone, address)) return;
    requestPhoneSync("PairPhone", `${phone}|${address}`);
}

$("phoneAddress").addEventListener("input", () => renderPhoneSync());
$("phoneAddress").addEventListener("keydown", event => {
    if (event.key === "Enter" && !$("phonePair").disabled) sendPhonePairing();
});
$("phonePcAddress").addEventListener("change", () => {
    phonePcAddressChosen = true;
    renderPhoneSync();
});
$("phonePair").addEventListener("click", sendPhonePairing);

$("phoneEnabled").addEventListener("change", () => {
    requestPhoneSync("SetPhoneSync", $("phoneEnabled").checked ? "1" : "0");
    // Maestro's answer sets the switch; until then it shows what was asked.
    $("phoneEnabled").disabled = true;
});

// Esc, or a press outside, closes a dialog, and Tab stays within it. The press
// must begin outside too: one that ends a selection of its text there doesn't.
function phoneDialogKeys(dialog, stops, close) {
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", event => { pressedOutside = event.target === dialog; });
    dialog.addEventListener("click", event => {
        if (event.target === dialog && pressedOutside) close();
        pressedOutside = false;
    });
    dialog.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
        } else if (event.key === "Tab") {
            const nodes = stops();
            const index = nodes.indexOf(document.activeElement);
            event.preventDefault();
            nodes[event.shiftKey ? (index <= 0 ? nodes.length : index) - 1 : (index + 1) % nodes.length].focus();
        }
    });
}

$("phoneFingerprintOpen").addEventListener("click", () => togglePhoneFingerprint(true));
$("phoneFingerprintClose").addEventListener("click", () => togglePhoneFingerprint(false));
phoneDialogKeys($("phoneFingerprintDialog"), () => [$("phoneFingerprintClose")], () => togglePhoneFingerprint(false));

$("phoneRefusedOpen").addEventListener("click", () => togglePhoneRefused(true));
$("phoneRefusedClose").addEventListener("click", () => togglePhoneRefused(false));

// What was shown is dismissed: Maestro lists them again if another came since.
$("phoneRefusedDismiss").addEventListener("click", event => {
    phoneDismissing = true;
    $("phoneRefusedProblem").textContent = "";
    send("DismissPhoneRefused", event.currentTarget.dataset.key);
});

// The list is a stop too when it scrolls, for the arrow keys.
phoneDialogKeys($("phoneRefusedDialog"), () => {
    const list = $("phoneRefusedList");
    return [$("phoneRefusedClose"), ...(list.scrollHeight > list.clientHeight ? [list] : []), $("phoneRefusedDismiss")];
}, () => togglePhoneRefused(false));

$("phoneFirewallButton").addEventListener("click", () => requestPhoneSync("AllowPhoneFirewall"));
$("phoneShowCertificate").addEventListener("click", () => requestPhoneSync("ShowPhoneCertificate"));

$("phoneCopyServer").addEventListener("click", async () => {
    const url = MaestroPhoneSync.serverUrl(phoneSyncState);
    if (!url) return;
    try {
        await navigator.clipboard.writeText(url);
        showNotice("Copied the server's address.");
    } catch {
        showNotice("The address could not be copied.");
    }
});

// Pairing again replaces the certificate and the password, so it asks first.
$("phoneRepair").addEventListener("click", async () => {
    const sync = MaestroPhoneSync.clean(phoneSyncState);
    const confirmed = await confirmDialog({
        title: "Pair the iPhone again?",
        message: "A new certificate and password replace these, and sync stops until it's turned on again. Install the new certificate on the iPhone and type the new password in its calendar account.",
        confirmLabel: "Pair again"
    });
    if (confirmed && sync.phone && sync.address) requestPhoneSync("PairPhone", `${sync.phone}|${sync.address}`);
});

$("phoneForget").addEventListener("click", async () => {
    const confirmed = await confirmDialog({
        title: "Forget the iPhone?",
        message: "Sync stops, and the certificates, key and password hash are deleted from this PC. The firewall rule stays until you remove it. On the iPhone, remove the calendar account and the certificate too.",
        confirmLabel: "Forget",
        danger: true
    });
    if (confirmed) requestPhoneSync("ForgetPhone");
});

$("phoneRemoveRule").addEventListener("click", async () => {
    const confirmed = await confirmDialog({
        title: "Remove the firewall rule?",
        message: "Windows asks first, then the rule that let the iPhone in is removed.",
        confirmLabel: "Remove",
        danger: true
    });
    if (confirmed) requestPhoneSync("RemovePhoneFirewall");
});
