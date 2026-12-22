import pytest

from flask.slug import slugify


@pytest.mark.parametrize("text,expected", [
    ("Hello World", "hello-world"),
    ("  many   spaces  ", "many-spaces"),
    ("Caf\u00e9 au lait", "cafe-au-lait"),
    ("rock & roll!!", "rock-roll"),
    ("---already--dashed---", "already-dashed"),
    ("", ""),
    ("A" * 200, "a" * 80),
])
def test_slugify(text, expected):
    assert slugify(text) == expected


def test_max_length_is_respected_without_a_trailing_dash():
    assert slugify("word " * 30, max_length=12) == "word-word"
