"""Deterministic local rewrite heuristics for Milestone 3.

The service intentionally stays conservative:
- safe cleanup normalizes whitespace, punctuation spacing, and sentence starts
- filler removal is opt-in and limited to obvious disfluencies
- stronger rewrite adds a few extra deterministic cleanup heuristics without paraphrasing
"""

from __future__ import annotations

from dataclasses import dataclass
import re

from flowfree_rewrite.schemas import FormattingMode, RewriteStrength

FILLER_RE = re.compile(
    r"(?i)(?:(?<=^)|(?<=[\s,.;:!?]))(?:um+|uh+|erm+|ah+|mm+|hmm+)(?=$|[\s,.;:!?])"
)
SPACE_BEFORE_PUNCTUATION_RE = re.compile(r"\s+([,.;:!?])")
MISSING_SPACE_AFTER_PUNCTUATION_RE = re.compile(r"([,.;:!?])(?=[^\s,.;:!?\)\]}\-\"'])")
MULTISPACE_RE = re.compile(r"[^\S\r\n]+")
REPEATED_PUNCTUATION_RE = re.compile(r"([,.;:!?])\1+")
STANDALONE_LOWER_I_RE = re.compile(r"(?<![A-Za-z])i(?![A-Za-z])")


@dataclass(slots=True)
class RewriteResult:
    rewritten_text: str
    applied_operations: list[str]
    note: str
    passthrough: bool

    @property
    def changed(self) -> bool:
        return bool(self.applied_operations)


def rewrite_text(
    text: str,
    rewrite_strength: RewriteStrength,
    formatting_mode: FormattingMode,
    remove_fillers: bool,
) -> RewriteResult:
    if rewrite_strength == "off":
        return RewriteResult(
            rewritten_text=text,
            applied_operations=[],
            passthrough=True,
            note="Rewrite disabled; returning the raw transcript unchanged.",
        )

    operations: list[str] = []
    rewritten = text

    if remove_fillers:
        updated = _remove_fillers(rewritten)
        if updated != rewritten:
            rewritten = updated
            operations.append("remove_fillers")

    updated = _normalize_whitespace(rewritten)
    if updated != rewritten:
        rewritten = updated
        operations.append("trim_and_collapse_whitespace")

    updated = _normalize_punctuation_spacing(rewritten)
    if updated != rewritten:
        rewritten = updated
        operations.append("normalize_punctuation_spacing")

    updated = _capitalize_sentence_starts(rewritten)
    if updated != rewritten:
        rewritten = updated
        operations.append("capitalize_sentence_starts")

    if rewrite_strength == "stronger-rewrite":
        updated = _normalize_standalone_pronoun_i(rewritten)
        if updated != rewritten:
            rewritten = updated
            operations.append("normalize_standalone_i")

        updated = _collapse_repeated_punctuation(rewritten)
        if updated != rewritten:
            rewritten = updated
            operations.append("collapse_repeated_punctuation")

        updated = _ensure_terminal_punctuation(rewritten, formatting_mode)
        if updated != rewritten:
            rewritten = updated
            operations.append("ensure_terminal_punctuation")

    passthrough = not operations
    return RewriteResult(
        rewritten_text=rewritten,
        applied_operations=operations,
        passthrough=passthrough,
        note=_build_note(rewrite_strength, remove_fillers, passthrough),
    )


def _build_note(
    rewrite_strength: RewriteStrength,
    remove_fillers: bool,
    passthrough: bool,
) -> str:
    if passthrough:
        if remove_fillers:
            return "No deterministic cleanup changes were needed after filler-removal checks."
        return "No deterministic cleanup changes were needed."

    if rewrite_strength == "safe-cleanup":
        return "Applied conservative local cleanup heuristics without paraphrasing."

    return "Applied stronger deterministic local cleanup heuristics while preserving meaning."


def _remove_fillers(text: str) -> str:
    without_fillers = FILLER_RE.sub("", text)
    without_fillers = re.sub(r"\s+,", ",", without_fillers)
    without_fillers = re.sub(r"\(\s*\)", "", without_fillers)
    return without_fillers


def _normalize_whitespace(text: str) -> str:
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    normalized = "\n".join(MULTISPACE_RE.sub(" ", line).strip() for line in normalized.split("\n"))
    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    return normalized.strip()


def _normalize_punctuation_spacing(text: str) -> str:
    normalized = SPACE_BEFORE_PUNCTUATION_RE.sub(r"\1", text)
    normalized = MISSING_SPACE_AFTER_PUNCTUATION_RE.sub(r"\1 ", normalized)
    normalized = re.sub(r"([(\[{])\s+", r"\1", normalized)
    normalized = re.sub(r"\s+([)\]}])", r"\1", normalized)
    normalized = re.sub(r" {2,}", " ", normalized)
    normalized = re.sub(r"\n +", "\n", normalized)
    normalized = re.sub(r" +\n", "\n", normalized)
    return normalized.strip()


def _capitalize_sentence_starts(text: str) -> str:
    if not text:
        return text

    chars = list(text)
    should_capitalize = True
    leading_punctuation = set(' "\'([{')

    for index, char in enumerate(chars):
        if should_capitalize:
            if char in leading_punctuation:
                continue
            if char.isalpha():
                chars[index] = char.upper()
                should_capitalize = False
                continue
            if char.isdigit():
                should_capitalize = False
                continue

        if char in ".!?\n":
            should_capitalize = True
        elif char.isalpha() or char.isdigit():
            should_capitalize = False

    return "".join(chars)


def _normalize_standalone_pronoun_i(text: str) -> str:
    return STANDALONE_LOWER_I_RE.sub("I", text)


def _collapse_repeated_punctuation(text: str) -> str:
    return REPEATED_PUNCTUATION_RE.sub(r"\1", text)


def _ensure_terminal_punctuation(text: str, formatting_mode: FormattingMode) -> str:
    if not text or formatting_mode == "notes-bullets":
        return text
    if not re.search(r"[A-Za-z0-9]$", text):
        return text
    return f"{text}."
