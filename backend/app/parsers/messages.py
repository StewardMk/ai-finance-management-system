"""Parse Zambian payment messages into transaction drafts.

Providers covered (formats taken from real messages):
  * MTN MoMo           - "Y'ello. ..." (payments, received, Virtual Card by MoMo)
  * Airtel Money       - "You have received / Payment of ... Till Number / Money sent / withdrawn ... TID: PP261125.0948.F20007"
  * ZICB bank          - card purchases, account debit/credit, SENDTOMOBILE transfers
  * Izwe Zambia        - "Payment Receipt SALE APPROVED at <merchant> Amount: K..."

Design rules (they match the rest of the app):
  * A parser never saves anything. It returns a draft; the app shows it for review.
  * Messages that are not a completed money movement (wrong PIN, OTP / card codes,
    balance enquiries, failed or declined sales) are returned as "ignored" with a reason.
  * Anything unknown is "unrecognised", never guessed.
  * Money sent to another person is an expense. Money moved between the user's own
    accounts (cash withdrawal, virtual-card top-up) is suggested as a transfer, which the
    app stores in `transfers` so it never counts as spending or income.
  * Only the extracted fields are meant to leave the phone, not the message text.
"""
from __future__ import annotations

import datetime as dt
import re
from dataclasses import dataclass, field

AMT = r"([\d,]+(?:\.\d{1,2})?)"
_DATE_FMT = {"dmy_abbr": "%d-%b-%Y"}


def _amt(s: str) -> float:
    return round(float(s.replace(",", "")), 2)


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace(" ", " ")).strip()


@dataclass
class ParsedMessage:
    provider: str                       # mtn_momo | airtel_money | zicb | izwe
    event: str                          # payment | received | send_money | cash_withdrawal | card_purchase | card_topup | bank_debit | bank_credit | bank_transfer
    suggested_type: str                 # expense | income | transfer_out | transfer_in
    amount: float
    currency: str = "ZMW"
    merchant: str = ""
    description: str = ""
    counterparty: str = ""
    counterparty_msisdn: str = ""
    reference: str = ""                 # transaction id; used to detect duplicates
    occurred_at: dt.datetime | None = None
    account_hint: str = ""              # e.g. "XX26036", "card ending 5601"
    balance: float | None = None
    category_hint: str = ""             # only for obvious cases (airtime / data bundles)
    needs_fx: bool = False              # amount is not in ZMW
    possible_own_transfer: bool = False # recipient may be one of the user's own wallets
    confidence: float = 0.95
    notes: list[str] = field(default_factory=list)

    def to_draft(self) -> dict | None:
        """Fields for POST /api/transactions, or None for transfers / foreign currency."""
        if self.suggested_type not in ("expense", "income") or self.needs_fx:
            return None
        text = " ".join(x for x in (self.merchant, self.description) if x)
        return {
            "date": (self.occurred_at or dt.datetime.now()).date().isoformat(),
            "merchant": self.merchant or self.counterparty,
            "description": self.description or text,
            "type": self.suggested_type,
            "amount": self.amount,
        }


@dataclass
class ParseResult:
    status: str                         # parsed | ignored | unrecognised
    message: ParsedMessage | None = None
    reason: str = ""


# --- messages that are known but are not a money movement ------------------------------
IGNORE_RULES: list[tuple[re.Pattern, str]] = [
    (re.compile(r"Wrong PIN entered", re.I), "PIN error notice"),
    (re.compile(r"Please find the Mastercard Code", re.I),
     "card verification code; the real charge arrives as a 'debited for purchase' message"),
    (re.compile(r"transaction was not successful|transaction failed", re.I), "failed transaction"),
    (re.compile(r"SALE DECLINED", re.I), "declined sale"),
    (re.compile(r"Your current balance is", re.I), "balance enquiry"),
    (re.compile(r"\b(?:OTP|one[- ]time (?:pin|password)|verification code)\b", re.I), "one-time code"),
]


def _balance(text: str) -> float | None:
    m = (re.search(r"(?:[Bb]al(?:ance)?(?: is)?|[Aa]vail)\s*:?\s*ZMW\s*([\d,]+\.\d{2})", text)
         or re.search(r"[Yy]our new balance\s*:?\s*([\d,]+\.\d{2})\s*ZMW", text))
    return _amt(m.group(1)) if m else None


def _split_who(who: str) -> tuple[str, str]:
    """'976549012 JOHN BANDA' -> ('JOHN BANDA', '976549012')."""
    who = who.strip()
    m = re.match(r"^(\+?\d{9,12})\s*-?\s*(.*)$", who)
    return (m.group(2).strip(), m.group(1)) if m else (who, "")


def _airtel_tid(text: str) -> tuple[str, dt.datetime | None]:
    """Airtel's TID carries the time: PP261125.0948.F20007 -> 2026-11-25 09:48."""
    m = re.search(r"TID\s*:?\s*([A-Z]{2})(\d{2})(\d{2})(\d{2})\.(\d{2})(\d{2})\.([A-Z]\d{5})", text)
    if not m:
        return "", None
    tid = f"{m.group(1)}{m.group(2)}{m.group(3)}{m.group(4)}.{m.group(5)}{m.group(6)}.{m.group(7)}"
    try:
        when = dt.datetime(2000 + int(m.group(2)), int(m.group(3)), int(m.group(4)),
                           int(m.group(5)), int(m.group(6)))
    except ValueError:
        when = None
    return tid, when


# --- individual message formats ---------------------------------------------------------
def _mtn_payment(m: re.Match, t: str) -> ParsedMessage:
    when = dt.datetime.strptime(m["dt"], "%Y-%m-%d %H:%M:%S")
    msg_m = re.search(r"Message\s*[-:]+\s*(.*?)\.?\s*Your new balance", t)
    msg = msg_m.group(1).strip() if msg_m else ""
    ref = (re.search(r"Financial Transaction ID\s*:\s*(\d+)", t) or [None, ""])[1]
    merchant, desc, hint = m["to"].strip(), msg, ""
    bundle = re.search(r"purchased (.+?) for \d+ valid until", msg)
    if bundle:                                   # data bundle: do not keep the phone number
        merchant, desc, hint = "MTN data bundle", bundle.group(1).strip(), "Airtime & Data"
    elif "airtime" in t.lower():
        hint = "Airtime & Data"
    return ParsedMessage("mtn_momo", "payment", "expense", _amt(m[1]), merchant=merchant,
                         description=desc, reference=ref, occurred_at=when,
                         balance=_balance(t), category_hint=hint)


def _mtn_received(m: re.Match, t: str) -> ParsedMessage:
    who, msisdn = _split_who(m["who"])
    return ParsedMessage("mtn_momo", "received", "income", _amt(m[1]), counterparty=who,
                         counterparty_msisdn=msisdn,
                         occurred_at=dt.datetime.strptime(m["dt"], "%Y-%m-%d %H:%M:%S"),
                         balance=_balance(t))


def _mtn_card_topup(m: re.Match, t: str) -> ParsedMessage:
    return ParsedMessage("mtn_momo", "card_topup", "transfer_in", _amt(m[2]),
                         account_hint=f"MoMo virtual card ending {m[1]}", confidence=0.9,
                         notes=["Source wallet is not in the message: ask the user (usually MTN MoMo)."])


def _mtn_card_purchase(m: re.Match, t: str) -> ParsedMessage:
    cur = m["cur"]
    notes = [] if cur == "ZMW" else [f"Charged in {cur}: the ZMW amount is not in the message. Ask the user or use a rate."]
    return ParsedMessage("mtn_momo", "card_purchase", "expense", _amt(m["amt"]), currency=cur,
                         merchant=m["m"].strip(), account_hint=f"MoMo virtual card ending {m['card']}",
                         needs_fx=cur != "ZMW", balance=_balance(t),
                         confidence=0.9 if cur == "ZMW" else 0.75, notes=notes)


def _airtel_received(m: re.Match, t: str) -> ParsedMessage:
    who, msisdn = _split_who(m["who"])
    tid, when = _airtel_tid(t)
    return ParsedMessage("airtel_money", "received", "income", _amt(m[1]), counterparty=who,
                         counterparty_msisdn=msisdn, reference=tid, occurred_at=when,
                         balance=_balance(t))


def _airtel_till(m: re.Match, t: str) -> ParsedMessage:
    tid, when = _airtel_tid(t)
    name = m["name"].strip()
    hint = "Airtime & Data" if re.search(r"airtel networks|airtime", name, re.I) else ""
    return ParsedMessage("airtel_money", "payment", "expense", _amt(m[1]), merchant=name,
                         description=f"Till {m['till']}", reference=tid, occurred_at=when,
                         balance=_balance(t), category_hint=hint)


def _airtel_withdraw(m: re.Match, t: str) -> ParsedMessage:
    tid, when = _airtel_tid(t)
    return ParsedMessage("airtel_money", "cash_withdrawal", "transfer_out", _amt(m[1]),
                         counterparty=m["name"].strip(), description=f"Agent {m['agent']}",
                         reference=tid, occurred_at=when, balance=_balance(t), confidence=0.9,
                         notes=["Cash out: transfer from this wallet to a Cash account. "
                                "Any agent fee is a separate expense."])


def _airtel_sent(m: re.Match, t: str) -> ParsedMessage:
    tid, when = _airtel_tid(t)
    return ParsedMessage("airtel_money", "send_money", "expense", _amt(m["amt"]),
                         counterparty=m["who"].strip(), counterparty_msisdn=m["num"],
                         reference=tid, occurred_at=when, balance=_balance(t),
                         possible_own_transfer=True, confidence=0.85,
                         notes=["Person-to-person. If the number is one of the user's own wallets this is a transfer."])


def _izwe(m: re.Match, t: str) -> ParsedMessage:
    when = dt.datetime.strptime(f"{m['d']} {m['t']}", "%B %d, %Y %I:%M %p")
    return ParsedMessage("izwe", "card_purchase", "expense", _amt(m[2]), merchant=m[1].strip(),
                         occurred_at=when, confidence=0.9,
                         notes=["Paying account is not in the receipt: ask the user."])


def _zicb_card(m: re.Match, t: str) -> ParsedMessage:
    when = dt.datetime.strptime(m["d"], "%d-%b-%Y")
    return ParsedMessage("zicb", "card_purchase", "expense", _amt(m[1]), merchant=m["m"].strip(),
                         account_hint=f"account ending {m['acc']}", occurred_at=when,
                         balance=_balance(t), notes=["Date only: time not in the message."])


def _zicb_acc(m: re.Match, t: str) -> ParsedMessage:
    credit = m["dir"].lower() == "credited"
    when = dt.datetime.strptime(m["d"], "%d-%b-%Y")
    return ParsedMessage("zicb", "bank_credit" if credit else "bank_debit",
                         "income" if credit else "expense", _amt(m["amt"]),
                         description="Bank credit" if credit else "Bank debit",
                         account_hint=f"account {m['acc']}", occurred_at=when, balance=_balance(t),
                         confidence=0.7 if credit else 0.6,
                         notes=["No merchant or sender in the message: the user must say what it was."
                                + ("" if credit else " Could also be the fee of a transfer sent just before.")])


def _zicb_transfer(m: re.Match, t: str) -> ParsedMessage:
    to = m["to"].strip()
    mm = re.match(r"^(\d{9,12})\s*-\s*(.*)$", to)
    msisdn, name = (mm.group(1), mm.group(2).strip()) if mm else ("", to)
    when = dt.datetime.strptime(f"{m['mon']} {m['day']} {m['time']} {m['y']}", "%b %d %H:%M:%S %Y")
    return ParsedMessage("zicb", "bank_transfer", "expense", _amt(m[1]), counterparty=name,
                         counterparty_msisdn=msisdn, reference=m["ref"], occurred_at=when,
                         possible_own_transfer=True, confidence=0.85,
                         notes=["Bank to mobile wallet. If the number is the user's own wallet this is a transfer."])


Y = r"^Y.?ello[.,!]?\s*"
HANDLERS: list[tuple[re.Pattern, callable]] = [
    (re.compile(Y + rf"Payment of ZMW {AMT} to (?P<to>.+?) successful at (?P<dt>\d{{4}}-\d{{2}}-\d{{2}} \d{{2}}:\d{{2}}:\d{{2}})", re.I), _mtn_payment),
    (re.compile(Y + rf"You have received ZMW {AMT}(?: ZMW)? from (?P<who>.+?) at (?P<dt>\d{{4}}-\d{{2}}-\d{{2}} \d{{2}}:\d{{2}}:\d{{2}})", re.I), _mtn_received),
    (re.compile(Y + rf"Your Virtual Card By MoMo ending with (\d{{4}}) has been topped up with ZMW {AMT}", re.I), _mtn_card_topup),
    (re.compile(Y + rf"Transaction of (?P<cur>[A-Z]{{3}}) {AMT.replace('(', '(?P<amt>', 1)} on your Virtual Card By MoMo ending with (?P<card>\d{{4}}) at (?P<m>.+?) has been completed", re.I), _mtn_card_purchase),
    (re.compile(rf"^You have received ZMW {AMT} from (?P<who>.+?)\.\s*Dial", re.I), _airtel_received),
    (re.compile(rf"^Payment of ZMW {AMT} Till Number (?P<till>\S+) (?P<name>.+?)\.\s*Airtel Money bal", re.I), _airtel_till),
    (re.compile(rf"^You have withdrawn ZMW {AMT} from (?P<agent>\d+) (?P<name>.+?)\.\s*Bal is", re.I), _airtel_withdraw),
    (re.compile(rf"^Money sent to (?P<who>.+?) on (?P<num>[^\s.]*)\s*\.\s*Amount ZMW {AMT.replace('(', '(?P<amt>', 1)}", re.I), _airtel_sent),
    (re.compile(rf"Payment Receipt\s*SALE APPROVED at (.+?)\s*Amount:\s*K{AMT} at (?P<d>[A-Za-z]+ \d{{1,2}}, \d{{4}}) at (?P<t>\d{{1,2}}:\d{{2}} [AP]M)", re.I), _izwe),
    (re.compile(rf"^ZMW {AMT} debited for purchase\W*(?P<m>.+?) from account\W*(?P<acc>\d{{4}})\b.*? on (?P<d>\d{{2}}-[A-Za-z]{{3}}-\d{{4}})", re.I), _zicb_card),
    (re.compile(rf"^Your Acc (?P<acc>X*\d+) has been (?P<dir>debited|credited) with ZMW {AMT.replace('(', '(?P<amt>', 1)} on (?P<d>\d{{2}}-[A-Za-z]{{3}}-\d{{4}})", re.I), _zicb_acc),
    (re.compile(rf"You have successfully transferred ZMW {AMT} to (?P<to>.+?) with reference number:?\s*(?P<ref>\w+) on \w{{3}} (?P<mon>\w{{3}}) (?P<day>\d{{1,2}}) (?P<time>\d{{2}}:\d{{2}}:\d{{2}}) (?:CAT )?(?P<y>\d{{4}})", re.I), _zicb_transfer),
]


def parse_message(text: str, received_at: dt.datetime | None = None) -> ParseResult:
    """Parse one message. `received_at` is used only when the message has no time."""
    t = _norm(text or "")
    if not t:
        return ParseResult("unrecognised", reason="empty message")
    for pat, reason in IGNORE_RULES:
        if pat.search(t):
            return ParseResult("ignored", reason=reason)
    for pat, handler in HANDLERS:
        m = pat.search(t)
        if m:
            parsed = handler(m, t)
            if parsed.occurred_at is None and received_at is not None:
                parsed.occurred_at = received_at
                parsed.notes.append("Time taken from when the message arrived.")
            return ParseResult("parsed", parsed)
    return ParseResult("unrecognised", reason="no known provider format matched")


def merge_duplicates(items: list[ParsedMessage], window_minutes: int = 5) -> list[ParsedMessage]:
    """Remove the same payment reported twice.

    1. Same provider + same transaction id -> keep one.
    2. An Izwe receipt and an Airtel Money 'Till ... IZWE' payment for the same amount within
       a few minutes are one purchase: keep the Airtel one (it knows the wallet and TID) and
       take the real merchant name from the Izwe receipt.
    """
    seen: set[tuple[str, str]] = set()
    out: list[ParsedMessage] = []
    for it in items:
        key = (it.provider, it.reference)
        if it.reference and key in seen:
            continue
        seen.add(key)
        out.append(it)

    window = dt.timedelta(minutes=window_minutes)
    drop: set[int] = set()
    for i, izwe in enumerate(out):
        if izwe.provider != "izwe" or not izwe.occurred_at:
            continue
        for a in out:
            if (a.provider == "airtel_money" and "izwe" in a.merchant.lower() and a.amount == izwe.amount
                    and a.occurred_at and abs(a.occurred_at - izwe.occurred_at) <= window):
                a.notes.append(f"Merchant name taken from the matching Izwe receipt (was {a.merchant}).")
                a.merchant, a.confidence = izwe.merchant, max(a.confidence, 0.95)
                drop.add(i)
                break
    return [x for i, x in enumerate(out) if i not in drop]
