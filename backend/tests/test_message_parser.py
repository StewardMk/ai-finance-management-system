"""Payment-message parser tests. Fixtures are real message formats with names, phone numbers,
balances and codes replaced by placeholders."""
import datetime as dt

import pytest

from app.parsers import merge_duplicates, parse_message


def parsed(text, **kw):
    r = parse_message(text, **kw)
    assert r.status == "parsed", (r.status, r.reason)
    return r.message


# ---------------- MTN MoMo ----------------
def test_mtn_airtime_payment():
    m = parsed("Yello, Payment of ZMW 5.00 to Airtel Airtime  successful at 2026-11-28 14:23:00. "
               "Message -: primenet solutions. Your new balance 20.50 ZMW. "
               "Financial Transaction ID:11237034451. Thank you for using MTN Mobile Money")
    assert (m.provider, m.suggested_type, m.amount) == ("mtn_momo", "expense", 5.0)
    assert m.merchant == "Airtel Airtime"
    assert m.reference == "11237034451"
    assert m.occurred_at == dt.datetime(2026, 11, 28, 14, 23)
    assert m.category_hint == "Airtime & Data"
    assert m.balance == 20.5


def test_mtn_data_bundle_hides_phone_number():
    m = parsed("Y'ello. Payment of ZMW 10.00 to Mobile Money successful at 2026-11-29 14:11:36.Message:- "
               "Y'ello! You have successfully purchased K10: 7GB 24hrs for 260970000000 valid until "
               "2026-11-30 14:11:35.945.. Your new balance: 15.00 ZMW.Financial Transaction ID: 11246417433. "
               "Enjoy quicker & easier transactions on the MoMo app.")
    assert m.merchant == "MTN data bundle" and m.description == "K10: 7GB 24hrs"
    assert "260970000000" not in (m.merchant + m.description)
    assert m.category_hint == "Airtime & Data" and m.reference == "11246417433"


def test_mtn_received_with_doubled_currency():
    m = parsed("Y'ello. You have received ZMW 100.00 ZMW from JANE BANDA at 2026-11-28 13:50:30. "
               "Dial *115# to view balance. Thank you for using Momo from MTN.")
    assert (m.suggested_type, m.amount, m.counterparty) == ("income", 100.0, "JANE BANDA")
    assert m.occurred_at == dt.datetime(2026, 11, 28, 13, 50, 30)


def test_mtn_virtual_card_topup_is_a_transfer():
    m = parsed("Y'ello. Your Virtual Card By MoMo ending with 5601 has been topped up with ZMW 30.00 .")
    assert (m.event, m.suggested_type, m.amount) == ("card_topup", "transfer_in", 30.0)
    assert "5601" in m.account_hint
    assert m.to_draft() is None                      # never becomes spending or income


def test_mtn_virtual_card_usd_purchase_needs_fx():
    m = parsed("Y'ello. Transaction of USD 0.60 on your Virtual Card By MoMo ending with 5601 at TikTok "
               "has been completed. New Balance: ZMW 12.00",
               received_at=dt.datetime(2026, 11, 11, 11, 32))
    assert (m.currency, m.amount, m.merchant, m.needs_fx) == ("USD", 0.6, "TikTok", True)
    assert m.occurred_at == dt.datetime(2026, 11, 11, 11, 32)   # no time in message -> arrival time
    assert m.to_draft() is None                                   # no guessing a ZMW amount


# ---------------- Airtel Money ----------------
def test_airtel_received_reads_time_from_tid():
    m = parsed("You have received ZMW 169.00 from 977000000 JOHN BANDA.Dial *115# to check your new Bal. "
               "TID: PP261125.0948.F20007.")
    assert (m.suggested_type, m.amount) == ("income", 169.0)
    assert m.counterparty == "JOHN BANDA" and m.counterparty_msisdn == "977000000"
    assert m.reference == "PP261125.0948.F20007"
    assert m.occurred_at == dt.datetime(2026, 11, 25, 9, 48)


def test_airtel_till_payment_airtime():
    m = parsed("Payment of ZMW 5.00 Till Number SOCHESCARE AIRTEL NETWORKS SELF CARE SOCHE. "
               "Airtel Money bal is ZMW 40.00. TID : MP261125.0949.B51174.")
    assert (m.suggested_type, m.amount, m.merchant) == ("expense", 5.0, "AIRTEL NETWORKS SELF CARE SOCHE")
    assert m.description == "Till SOCHESCARE" and m.category_hint == "Airtime & Data"
    assert m.balance == 40.0


def test_airtel_cash_withdrawal_is_a_transfer():
    m = parsed("You have withdrawn ZMW 50.00 from 27024 JANE DOE. Bal is ZMW 10.00. TID: CO261125.1015.F90373.")
    assert (m.event, m.suggested_type, m.amount) == ("cash_withdrawal", "transfer_out", 50.0)
    assert m.occurred_at == dt.datetime(2026, 11, 25, 10, 15)


def test_airtel_money_sent_to_person_is_expense():
    m = parsed("Money sent to JOHN BANDA on 260977000000.Amount ZMW 820.00. Your bal is ZMW 5.00.TID: PP261125.1125.N94052.")
    assert (m.event, m.suggested_type, m.amount) == ("send_money", "expense", 820.0)
    assert m.counterparty == "JOHN BANDA" and m.counterparty_msisdn == "260977000000"
    assert m.possible_own_transfer is True


# ---------------- ZICB bank ----------------
def test_zicb_card_purchase_with_garbled_separator():
    m = parsed("ZMW 12.72 debited for purchase ¡ TikTok from account..6036 Avail ZMW 100.00 on 19-NOV-2026. Call 7000 for any query.")
    assert (m.suggested_type, m.amount, m.merchant) == ("expense", 12.72, "TikTok")
    assert m.occurred_at == dt.datetime(2026, 11, 19) and m.balance == 100.0
    assert "6036" in m.account_hint


def test_zicb_credit_and_debit_need_user_input():
    c = parsed("Your Acc XX26036 has been credited with ZMW 120.00 on 18-Nov-2026.Balance: ZMW 500.00")
    d = parsed("Your Acc XX26036 has been debited with ZMW 10.00 on 19-Nov-2026.Balance: ZMW 490.00")
    assert (c.suggested_type, c.amount) == ("income", 120.0)
    assert (d.suggested_type, d.amount) == ("expense", 10.0)
    assert d.confidence < 0.7          # below the review threshold


def test_zicb_sendtomobile_transfer():
    m = parsed("Dear TEST USER, You have successfully transferred ZMW 22.00 to 260977000004-JANE DOE with reference "
               "number: 022UDCN263230006 on Thu Nov 19 16:05:08 CAT 2026. For any query, please contact us "
               "through Toll Free +260 211 233 707")
    assert (m.event, m.amount, m.reference) == ("bank_transfer", 22.0, "022UDCN263230006")
    assert m.counterparty == "JANE DOE" and m.counterparty_msisdn == "260977000004"
    assert m.occurred_at == dt.datetime(2026, 11, 19, 16, 5, 8)
    assert m.possible_own_transfer is True


# ---------------- Izwe receipts ----------------
def test_izwe_approved_receipt():
    m = parsed("Payment Receipt SALE APPROVED at ICYPEED LIMITED Amount: K597.00 at October 29, 2026 at 3:30 PM GMT 2 "
               "https://tinyurl.com/xxxx")
    assert (m.merchant, m.amount) == ("ICYPEED LIMITED", 597.0)
    assert m.occurred_at == dt.datetime(2026, 10, 29, 15, 30)


def test_izwe_receipt_with_no_spaces():
    m = parsed("Payment ReceiptSALE APPROVED at ABERITAS FOOD SUPPLIERSAmount: K37.00 at November 24, 2026 at 8:44 PM GMT 2https://tinyurl.com/xxxx")
    assert (m.merchant, m.amount) == ("ABERITAS FOOD SUPPLIERS", 37.0)
    assert m.occurred_at == dt.datetime(2026, 11, 24, 20, 44)


# ---------------- ignore / unknown ----------------
@pytest.mark.parametrize("text,reason", [
    ("Wrong PIN entered. Forgot your PIN? To RESET it, dial *115#, select Account/PIN, then My PIN and Reset/Forgot PIN", "PIN"),
    ("Dear TEST USER Your SENDTOMOBILE transaction was not successful. Please try again later. Toll Free: +260 211 233 707", "failed"),
    ("Payment Receipt SALE DECLINED at ICYPEED LIMITED Amount: K597.00 at October 29, 2026 at 3:28 PM GMT 2 https://tinyurl.com/xxxx", "declined"),
    ("Please find the Mastercard Code: 123456 valid for your purchase worth USD 0.00 at ANTHROPIC on 18.11.2026, 11:58 with your card ending 536559******0748", "card verification"),
    ("Your current balance is ZMW 10.00 From Account#: 101XXXXXXX036.Call us through the Toll-Free number", "balance"),
])
def test_known_non_transactions_are_ignored(text, reason):
    r = parse_message(text)
    assert r.status == "ignored" and reason in r.reason


def test_unknown_text_is_not_guessed():
    assert parse_message("Win a free phone! Dial *123# now").status == "unrecognised"
    assert parse_message("").status == "unrecognised"


# ---------------- duplicates ----------------
IZWE = ("Payment Receipt SALE APPROVED at ICYPEED LIMITED Amount: K597.00 at October 29, 2026 at 3:30 PM GMT 2 https://tinyurl.com/x")
AIRTEL = "Payment of ZMW 597.00 Till Number IZWEPAY15 IZWE ZAMBIA. Airtel Money bal is ZMW 3.00 TID : MP261029.1530.C32354."


def test_izwe_receipt_and_airtel_message_are_one_purchase():
    out = merge_duplicates([parsed(AIRTEL), parsed(IZWE)])
    assert len(out) == 1
    assert out[0].provider == "airtel_money" and out[0].merchant == "ICYPEED LIMITED"
    assert out[0].reference == "MP261029.1530.C32354"


def test_same_amount_far_apart_is_not_merged():
    later = IZWE.replace("3:30 PM", "6:30 PM")
    assert len(merge_duplicates([parsed(AIRTEL), parsed(later)])) == 2


def test_same_transaction_id_is_kept_once():
    sms = "You have received ZMW 870.00 from 976549012 JOHN BANDA.Dial *115# to check your new Bal. TID: PP261125.1122.Z93656."
    assert len(merge_duplicates([parsed(sms), parsed(sms)])) == 1
