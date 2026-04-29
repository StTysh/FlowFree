from flowfree_rewrite.engine import rewrite_text


def test_safe_cleanup_normalizes_whitespace_punctuation_and_sentence_starts():
    result = rewrite_text(
        text="   hello   ,world.  this is   a test  ! ",
        rewrite_strength="safe-cleanup",
        formatting_mode="plain",
        remove_fillers=False,
    )

    assert result.rewritten_text == "Hello, world. This is a test!"
    assert result.passthrough is False
    assert result.applied_operations == [
        "trim_and_collapse_whitespace",
        "normalize_punctuation_spacing",
        "capitalize_sentence_starts",
    ]


def test_safe_cleanup_optionally_removes_obvious_fillers():
    result = rewrite_text(
        text="um i think uh this works",
        rewrite_strength="safe-cleanup",
        formatting_mode="plain",
        remove_fillers=True,
    )

    assert result.rewritten_text == "I think this works"
    assert "remove_fillers" in result.applied_operations
    assert result.changed is True


def test_stronger_rewrite_adds_terminal_punctuation_and_normalizes_i():
    result = rewrite_text(
        text="when i say this it works",
        rewrite_strength="stronger-rewrite",
        formatting_mode="plain",
        remove_fillers=False,
    )

    assert result.rewritten_text == "When I say this it works."
    assert "normalize_standalone_i" in result.applied_operations
    assert "ensure_terminal_punctuation" in result.applied_operations


def test_off_mode_preserves_raw_text_exactly():
    raw = "  leave this exactly as-is  "
    result = rewrite_text(
        text=raw,
        rewrite_strength="off",
        formatting_mode="plain",
        remove_fillers=False,
    )

    assert result.rewritten_text == raw
    assert result.applied_operations == []
    assert result.passthrough is True
