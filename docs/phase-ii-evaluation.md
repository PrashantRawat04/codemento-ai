# Phase II Evaluation Guide

## What the implementation records

- Account-level compiler attempts and accepted submissions.
- Challenges completed, XP, quiz sprint counts, and saved challenges.
- Fourteen days of compiler activity for a learner's practice rhythm.
- Learning-path completion by problem topic and a short ranked list of next problems.
- Badge conditions derived from account history.
- RAG library note and word counts, embedding/index mode, and a retrieval benchmark.

## Retrieval benchmark

The curated corpus lives in `backend/app/data/learning_notes.md` and `backend/app/data/learning_library.md`. The 12-question benchmark is in `backend/app/data/rag_benchmark.json`. Run `python -m scripts.evaluate_rag` from the backend directory after installing `requirements-rag.txt`. Record the printed retrieval mode and coverage with the release notes. A `CHECK` result means inspect the retrieved passage and adjust the note or query; the benchmark does not grade Gemini answer quality.

Latest local semantic retrieval run: **12/12 expected-concept checks (100%)** using LangChain, BAAI BGE small English v1.5, FastEmbed ONNX, and FAISS. This result checks retrieval coverage only; it is not a model-answer accuracy score.

## Manual learner journey

1. Create an account, verify it when SMTP is configured, sign out, and sign in again.
2. Start one of the 20 challenges in Python, change to another supported language, and confirm its matching starter template appears.
3. Run valid code, code with a syntax error, and code with a runtime error. Confirm the console displays the result and the AI error action receives the compiler output.
4. Submit a correct solution and one with a wrong output. Confirm public examples and private cases are checked, passed/total is displayed, and the AI action receives safe feedback. Expected output for a private failure must not be revealed.
5. Complete an accepted challenge twice. Confirm the challenge is only counted once for completion XP. A normal Run is not counted as a completed challenge.
6. Finish a quiz sprint and confirm XP, best score, and sprint count stay after refresh and sign-in.
7. Open Learning paths and verify recommendations, activity, topic progress, badges, and library information load from the account.
8. Save a challenge and a draft, then check they remain after signing in on another browser.
9. Request password recovery and verify the emailed one-time link expires and cannot be reused.
10. Exercise unavailable Gemini, compiler, and SMTP services; confirm users receive retryable, actionable messages and saved account data remains intact.

## Learner feedback prompts

Ask learners whether the next-problem recommendation made sense, whether error explanations led them to a fix, whether retrieved notes were relevant, and whether progress labels were understandable. Collect a task-completion rating and one open-ended improvement suggestion. Avoid recording secrets or source code in feedback forms.

## Release report template

Record date, commit, deployment environment, database migration status, service configuration, manual journey pass/fail notes, retrieval benchmark coverage, learner sample size, and any known limitations. Do not describe planned checks as completed results.
