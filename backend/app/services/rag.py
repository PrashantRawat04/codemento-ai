"""LangChain retrieval over the local learning notes, backed by BGE and FAISS."""

import hashlib
import json
import logging
import os
from pathlib import Path
import threading

from app.config import get_settings

logger = logging.getLogger(__name__)
_index_lock = threading.Lock()
_retriever_cache: dict[tuple[str, str, str], object] = {}
_last_mode = "not-initialized"
_last_error = ""


def _notes_path() -> Path:
    return Path(__file__).resolve().parents[1] / "data" / "learning_notes.md"


def _knowledge_files() -> list[Path]:
    data_dir = _notes_path().parent
    return sorted(data_dir.glob("*.md"))


def _knowledge_text() -> str:
    return "\n\n".join(f"# Source: {path.name}\n{path.read_text(encoding='utf-8')}" for path in _knowledge_files())


def _index_path() -> Path:
    configured = Path(get_settings().rag_index_path)
    if not configured.is_absolute():
        if os.getenv("VERCEL"):
            # Vercel function bundles are read-only; /tmp is writable for the life
            # of a warm function and safely holds both the index and model cache.
            configured = Path("/tmp/codemento-rag/faiss")
        else:
            configured = Path(__file__).resolve().parents[2] / configured
    return configured


def _note_chunks():
    from langchain_core.documents import Document
    from langchain_text_splitters import RecursiveCharacterTextSplitter

    documents = []
    for path in _knowledge_files():
        notes = path.read_text(encoding="utf-8")
        sections = [section.strip() for section in notes.split("\n## ") if section.strip()]
        documents.extend(Document(page_content=section, metadata={"source": path.name}) for section in sections)
    splitter = RecursiveCharacterTextSplitter(chunk_size=950, chunk_overlap=140)
    return splitter.split_documents(documents)


def _get_retriever():
    settings = get_settings()
    index_dir = _index_path()
    model_cache = index_dir.parent / "models"
    model_cache.mkdir(parents=True, exist_ok=True)
    # huggingface_hub reads these paths when it is imported, so configure them first.
    os.environ["HF_HOME"] = str(model_cache)
    os.environ["HF_HUB_CACHE"] = str(model_cache / "hub")
    os.environ["HF_XET_CACHE"] = str(model_cache / "xet")

    from langchain_community.vectorstores import FAISS
    from langchain_community.embeddings.fastembed import FastEmbedEmbeddings

    chunks = _note_chunks()
    if not chunks:
        return None
    chunk_text = "\n".join(document.page_content for document in chunks)
    content_hash = hashlib.sha256(chunk_text.encode("utf-8")).hexdigest()
    key = (settings.embedding_model, content_hash, str(_index_path().resolve()))
    if key in _retriever_cache:
        return _retriever_cache[key]

    with _index_lock:
        if key in _retriever_cache:
            return _retriever_cache[key]
        manifest_path = index_dir / "manifest.json"
        expected_manifest = {"embedding_model": settings.embedding_model, "embedding_runtime": "fastembed",
                             "content_sha256": content_hash,
                             "chunk_count": len(chunks)}
        index_files_exist = (index_dir / "index.faiss").is_file() and (index_dir / "index.pkl").is_file()
        valid_index = False
        if index_files_exist and manifest_path.is_file():
            try:
                valid_index = json.loads(manifest_path.read_text(encoding="utf-8")) == expected_manifest
            except (OSError, json.JSONDecodeError):
                valid_index = False

        embeddings = FastEmbedEmbeddings(model_name=settings.embedding_model, cache_dir=str(model_cache))
        if valid_index:
            # This is a local app-owned cache; the adjacent manifest must match the current
            # notes and model before LangChain is allowed to load its serialized metadata.
            vectorstore = FAISS.load_local(index_dir, embeddings, allow_dangerous_deserialization=True)
        else:
            vectorstore = FAISS.from_documents(chunks, embeddings, normalize_L2=True)
            index_dir.mkdir(parents=True, exist_ok=True)
            vectorstore.save_local(index_dir)
            manifest_path.write_text(json.dumps(expected_manifest, indent=2) + "\n", encoding="utf-8")

        retriever = vectorstore.as_retriever(search_type="similarity", search_kwargs={"k": min(4, len(chunks))})
        _retriever_cache[key] = retriever
        return retriever


def _keyword_context(query: str, chunks: list[str]) -> str:
    terms = {word.lower() for word in query.split() if len(word) > 2}
    ranked = sorted(chunks, key=lambda part: sum(term in part.lower() for term in terms), reverse=True)
    return "\n\n".join(ranked[:3])[:4500]


def retrieve_context(query: str) -> str:
    """Use semantic LangChain retrieval when enabled; retain a local keyword fallback."""
    global _last_mode, _last_error

    knowledge_files = _knowledge_files()
    if not knowledge_files:
        _last_mode, _last_error = "empty", "Learning notes file is missing."
        return ""
    chunks = [part.strip() for part in _knowledge_text().split("\n## ") if part.strip()]
    settings = get_settings()
    if settings.rag_enabled and chunks:
        try:
            retriever = _get_retriever()
            if retriever:
                query_prefix = settings.embedding_query_prefix.strip() if "bge" in settings.embedding_model.lower() else ""
                search_query = f"{query_prefix} {query}" if query_prefix else query
                documents = retriever.invoke(search_query)
                _last_mode, _last_error = "langchain-faiss", ""
                return "\n\n".join(document.page_content for document in documents)[:4500]
        except Exception as exc:
            _last_mode, _last_error = "keyword-fallback", str(exc)[:240]
            logger.exception("Semantic retrieval failed; using keyword retrieval for this tutor request.")
    else:
        _last_mode, _last_error = "keyword", ""
    return _keyword_context(query, chunks)


def retrieval_status() -> dict[str, object]:
    settings = get_settings()
    mode = _last_mode
    if mode == "not-initialized":
        mode = "langchain-faiss-pending" if settings.rag_enabled else "keyword"
    return {
        "enabled": settings.rag_enabled,
        "mode": mode,
        "embedding_model": settings.embedding_model,
        "last_error": _last_error,
    }
