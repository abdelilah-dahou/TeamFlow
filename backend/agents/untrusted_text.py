"""
Untrusted Text Sanitization for Markdown Comments.

Prevents prompt injection / card forgery in TeamFlow comment streams by neutralizing
fences and UI card injection markers from executor-provided output.
"""

import re
import unicodedata
from typing import Optional

_INVISIBLE_CODEPOINTS = frozenset({
    0x034F,  # Combining Grapheme Joiner
    0x115F,  # Hangul Choseong Filler
    0x1160,  # Hangul Jungseong Filler
    0x17B4,  # Khmer Vowel Inherent Aq
    0x17B5,  # Khmer Vowel Inherent Aa
    0x180E,  # Mongolian Vowel Separator
    0x3164,  # Hangul Filler
    0xFFA0,  # Halfwidth Hangul Filler
})


def strip_invisible_unicode(text: str) -> str:
    """Remove Unicode format/tag/invisible characters that can hide text or split tokens."""
    if not text:
        return ""
    return "".join(
        ch
        for ch in text
        if unicodedata.category(ch) != "Cf"
        and not (0xE0100 <= ord(ch) <= 0xE01EF)
        and ord(ch) not in _INVISIBLE_CODEPOINTS
    )


def neutralize_untrusted_markdown(text: Optional[str]) -> str:
    """
    Neutralizes untrusted text (e.g. from model code output, build steps, CI logs)
    before embedding it inside markdown comments.

    - Replaces every run of 3 or more backticks with the same number of single quotes ('),
      so the text cannot prematurely close or forge code fences.
    - Removes the markers 'json:teamflow-' and 'json:generative-' (case-insensitive)
      wherever they appear, preventing generative UI card injection.
    - Leaves everything else unchanged.
    """
    if not text:
        return ""
    if not isinstance(text, str):
        text = str(text)

    # 1. Replace every run of 3 or more backticks with the same number of single quotes
    res = re.sub(r'`{3,}', lambda m: "'" * len(m.group(0)), text)

    # 2. Remove markers json:teamflow- and json:generative- (case-insensitive)
    return strip_card_markers(res)


def strip_card_markers(text: str) -> str:
    """Remove invisible Unicode format chars and UI card markers, keeping code fences readable."""
    return re.sub(r'(?i)json:(?:teamflow|generative)-', '', strip_invisible_unicode(text))
