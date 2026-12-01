"""Test tool pencarian_web — normalisasi hasil & dispatcher antar provider."""
import json
import os
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from tools.search import DISPATCH, handle_search  # noqa: E402


class FakeResp:
    def __init__(self, data):
        self._data = data

    def raise_for_status(self):
        pass

    def json(self):
        return self._data


def _run(provider_env, fake_json, query="tes"):
    os.environ.update(provider_env)
    try:
        fake_client = MagicMock()
        fake_client.get.return_value = FakeResp(fake_json)
        fake_client.post.return_value = FakeResp(fake_json)
        with patch("tools.search.httpx.Client") as cls:
            cls.return_value.__enter__ = MagicMock(return_value=fake_client)
            cls.return_value.__exit__ = MagicMock(return_value=False)
            out = json.loads(handle_search({"query": query, "baca_sumber": False}))
    finally:
        for k in provider_env:
            os.environ.pop(k, None)
    return out


def test_searxng():
    out = _run(
        {"SEARCH_PROVIDER": "searxng", "SEARXNG_URL": "https://sx.example.com"},
        {"results": [{"title": "T", "url": "https://a", "content": "S"}]},
    )
    assert out["provider"] == "searxng"
    assert out["sumber"] == [{"no": 1, "judul": "T", "url": "https://a", "snippet": "S"}]


def test_brave():
    out = _run(
        {"SEARCH_PROVIDER": "brave", "BRAVE_API_KEY": "k"},
        {"web": {"results": [{"title": "T", "url": "https://a", "description": "S"}]}},
    )
    assert out["provider"] == "brave"
    assert out["sumber"][0]["snippet"] == "S"


def test_exa():
    out = _run(
        {"SEARCH_PROVIDER": "exa", "EXA_API_KEY": "k"},
        {"results": [{"title": "T", "url": "https://a", "text": "<p>S</p>"}]},
    )
    assert out["provider"] == "exa"
    assert out["sumber"][0]["snippet"] == "S"  # tag html dibersihkan


def test_tavily():
    out = _run(
        {"SEARCH_PROVIDER": "tavily", "TAVILY_API_KEY": "k"},
        {"results": [{"title": "T", "url": "https://a", "content": "S"}]},
    )
    assert out["provider"] == "tavily"
    assert out["sumber"][0]["snippet"] == "S"


def test_ddg():
    row = {"title": "T", "href": "https://a", "body": "S"}
    with patch("tools.search.httpx.Client"):
        with patch("duckduckgo_search.DDGS") as ddgs_cls:
            os.environ["SEARCH_PROVIDER"] = "ddg"
            try:
                ddgs_cls.return_value.__enter__.return_value.text.return_value = iter([row])
                out = json.loads(handle_search({"query": "tes", "baca_sumber": False}))
            finally:
                os.environ.pop("SEARCH_PROVIDER", None)
    assert out["provider"] == "ddg"
    assert out["sumber"][0]["snippet"] == "S"


def test_provider_tak_kenal():
    os.environ["SEARCH_PROVIDER"] = "yandex"
    try:
        handle_search({"query": "tes"})
        raise AssertionError("harus RuntimeError")
    except RuntimeError as e:
        assert "yandex" in str(e)
    finally:
        os.environ.pop("SEARCH_PROVIDER", None)


def test_key_kosong():
    os.environ["SEARCH_PROVIDER"] = "brave"
    try:
        os.environ.pop("BRAVE_API_KEY", None)
        handle_search({"query": "tes"})
        raise AssertionError("harus RuntimeError")
    except RuntimeError as e:
        assert "BRAVE_API_KEY" in str(e)
    finally:
        os.environ.pop("SEARCH_PROVIDER", None)


def test_semua_provider_terdaftar():
    assert set(DISPATCH) == {"searxng", "brave", "exa", "tavily", "ddg"}


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn()
            print(f"ok: {name}")
    print("semua test lulus")
