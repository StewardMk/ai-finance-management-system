import re


def clean_text(s) -> str:
    """Same cleaning as Notebook 1: lowercase, strip digits and punctuation."""
    if s is None:
        return ""
    s = str(s).lower()
    s = re.sub(r"[0-9]+", " ", s)
    s = re.sub(r"[^a-z ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()
