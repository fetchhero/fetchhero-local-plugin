---
name: index-status
description: Check the health, activity state, and indexing coverage of the user's local FetchHero document library on macOS. Use when the user asks whether indexing is finished, how many files are searchable, or why a document might not appear in search results.
---

# Check FetchHero Index Status

Call `get_index_status` (takes no arguments) to inspect aggregate library health without exposing local file paths or per-file error details.

## How to interpret the response

- **`activity`:** Current pipeline state (`watching`, `idle`, `indexing`, `discovering`, `updating`, `restoring`, `paused`, `needs_attention`, or `unavailable`).
- **`indexed_coverage`:** Fraction from `0` to `1`, computed as `indexed / (total - no_text)`—not the percentage of a folder scan processed. It may be `null` when totals are not yet known.
- **`provisional` & `discovery_complete`:** If `provisional` is `true` or `discovery_complete` is `false`, explicitly tell the user that counts and coverage are provisional and not yet final.
- **`counts`:** Distinguishes `indexed`, `failed`, `no_text`, `other_skipped`, and `remaining` files when available.

## Guidance

- Report counts accurately as returned; omit unknown or `null` metrics rather than guessing `0`.
- If `activity` is `paused`, `needs_attention`, or `unavailable`, advise the user to open FetchHero on their Mac to review folder permissions or resume indexing.
