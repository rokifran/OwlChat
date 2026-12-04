"""Test TOOL_MAX_PARALLEL: semaphore tool berat, tool ringan bebas, FIFO, regresi serial."""
import asyncio
import importlib
import os
import sys
import threading
import time
from pathlib import Path

os.environ["TOOL_MAX_PARALLEL"] = "2"  # set SEBELUM import tools_server
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import tools_server  # noqa: E402


class _Conc:
    """Pelacak max aktif handler via thread-safe counter."""

    def __init__(self):
        self.lock = threading.Lock()
        self.active = 0
        self.max_active = 0
        self.starts: list[float] = []

    def enter(self):
        with self.lock:
            self.active += 1
            self.max_active = max(self.max_active, self.active)
            self.starts.append(time.monotonic())

    def leave(self):
        with self.lock:
            self.active -= 1


def _fake_handler(tracker: _Conc, sleep_s: float):
    def handler(args: dict) -> str:
        tracker.enter()
        time.sleep(sleep_s)
        tracker.leave()
        return f"hasil-{sleep_s}"

    return handler


def test_heavy_dibatasi_semaphore():
    tracker = _Conc()
    asli = {}
    for nama in ("modifikasi_dokumen", "jalankan_kode"):
        asli[nama] = tools_server.HANDLERS[nama]
        tools_server.HANDLERS[nama] = _fake_handler(tracker, 0.3)
    try:

        async def run():
            return await asyncio.gather(*(tools_server.call_tool(n, {}) for n in ("modifikasi_dokumen", "jalankan_kode", "modifikasi_dokumen")))

        outs = asyncio.run(run())
    finally:
        tools_server.HANDLERS.update(asli)
    assert tracker.max_active == 2, tracker.max_active  # bukan 3 — di-gate semaphore
    assert all("hasil-0.3" in o[0].text for o in outs), [o[0].text for o in outs]  # tak ada ERROR:
    # FIFO: call ketiga mulai setelah slot bebas (start ketiga >= start pertama + 0.3 s)
    assert tracker.starts[2] >= tracker.starts[0] + 0.25, tracker.starts


def test_tool_ringan_tidak_disemaphore():
    tracker = _Conc()
    asli = tools_server.HANDLERS["baca_url"]
    tools_server.HANDLERS["baca_url"] = _fake_handler(tracker, 0.3)
    try:

        async def run():
            return await asyncio.gather(*(tools_server.call_tool("baca_url", {}) for _ in range(4)))

        t0 = time.monotonic()
        outs = asyncio.run(run())
        durasi = time.monotonic() - t0
    finally:
        tools_server.HANDLERS["baca_url"] = asli
    assert tracker.max_active == 4, tracker.max_active  # tanpa gate
    assert durasi < 0.6, durasi  # sanity: 4×0.3 s serial = 1.2 s
    assert all("hasil-0.3" in o[0].text for o in outs)


def test_tool_max_parallel_1_serial():
    os.environ["TOOL_MAX_PARALLEL"] = "1"
    try:
        importlib.reload(tools_server)
    finally:
        os.environ["TOOL_MAX_PARALLEL"] = "2"
    assert tools_server.TOOL_MAX_PARALLEL == 1, tools_server.TOOL_MAX_PARALLEL
    tracker = _Conc()
    asli = tools_server.HANDLERS["jalankan_kode"]
    tools_server.HANDLERS["jalankan_kode"] = _fake_handler(tracker, 0.3)
    try:

        async def run():
            return await asyncio.gather(*(tools_server.call_tool("jalankan_kode", {}) for _ in range(2)))

        asyncio.run(run())
    finally:
        tools_server.HANDLERS["jalankan_kode"] = asli
    assert tracker.max_active == 1, tracker.max_active  # serial = perilaku lama


def test_tool_tak_kenal_dan_error_path():
    async def run():
        asing = await tools_server.call_tool("tool_asing", {})
        asli = tools_server.HANDLERS["baca_url"]

        def boom(args: dict) -> str:
            raise RuntimeError("meledak")

        tools_server.HANDLERS["baca_url"] = boom
        try:
            err = await tools_server.call_tool("baca_url", {})
        finally:
            tools_server.HANDLERS["baca_url"] = asli
        return asing, err

    asing, err = asyncio.run(run())
    assert "Tool tidak dikenal: tool_asing" in asing[0].text, asing[0].text
    assert err[0].text.startswith("ERROR:"), err[0].text
    assert "meledak" in err[0].text, err[0].text


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            print(f"PASS: {name}")
    # kembalikan reload ke konfigurasi default ( semaphore 2 ) agar modul bersih
    os.environ["TOOL_MAX_PARALLEL"] = "2"
    importlib.reload(tools_server)
    print("semua test lulus")
