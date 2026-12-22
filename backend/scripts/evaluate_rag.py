"""Run a small retrieval benchmark against the curated CodeMento library.

Run from the backend folder with the RAG dependencies installed:
    python -m scripts.evaluate_rag
This measures whether the expected concepts appear in retrieved passages; it
does not claim that generated Gemini answers are factually correct.
"""

import json
from pathlib import Path

from app.services.rag import retrieve_context, retrieval_status


def main() -> None:
    root = Path(__file__).resolve().parents[1] / "app" / "data"
    cases = json.loads((root / "rag_benchmark.json").read_text(encoding="utf-8"))
    hits = 0
    for case in cases:
        context = retrieve_context(case["question"]).lower()
        matched = [term for term in case["expected_terms"] if term.lower() in context]
        passed = len(matched) == len(case["expected_terms"])
        hits += int(passed)
        label = "PASS" if passed else "CHECK"
        print(f"{label}: {case['question']} ({len(matched)}/{len(case['expected_terms'])} expected concepts retrieved)")
    print(f"\nRetrieval coverage: {hits}/{len(cases)} ({hits / max(1, len(cases)):.0%})")
    print(f"Retrieval status: {json.dumps(retrieval_status(), sort_keys=True)}")
    print("Review each CHECK manually; this benchmark measures retrieval coverage, not answer correctness.")


if __name__ == "__main__":
    main()
