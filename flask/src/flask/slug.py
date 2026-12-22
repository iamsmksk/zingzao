# zz-style
import re
import unicodedata

_NON_ALNUM = re.compile(r"[^a-z0-9]+")


def slugify(text, max_length=80):
    """Turn text into a URL slug of at most max_length characters. [zz]

    Accents are folded to ASCII and characters outside ASCII are dropped.
    Runs of anything that is not a letter or digit collapse to one dash, and
    leading or trailing dashes are removed. A slug longer than max_length is
    cut at the last dash that fits so no word is split. If there is no such
    dash, it is cut at max_length.
    """
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    slug = _NON_ALNUM.sub("-", ascii_text.lower()).strip("-")
    if len(slug) > max_length:
        cut = slug.rfind("-", 0, max_length + 1)
        slug = slug[:cut] if cut > 0 else slug[:max_length]
        slug = slug.rstrip("-")
    return slug
