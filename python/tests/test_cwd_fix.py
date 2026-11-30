"""Regresi: hasil tool bawaan tidak boleh jatuh ke cwd server (root project)."""
import os, sys, tempfile

sys.path.insert(0, os.path.abspath("python"))

# 1) _normalize_paths: relatif + cwd arg -> folder user; tanpa info -> no-op
os.environ.pop("OWLCHAT_USER_DATA_DIR", None)
from tools_server import _normalize_paths

user_dir = tempfile.mkdtemp(dir="/tmp/opencode/owlchat-regcheck")
args = _normalize_paths({"path": "out.mmd", "cwd": user_dir})
assert args["path"] == os.path.join(user_dir, "out.mmd"), args
assert _normalize_paths({"path": "out.mmd"}) == {"path": "out.mmd"}

# 2) code_run: cwd arg dipakai, bukan cwd proses server
from tools.code_run import handle_code_run

server_cwd = os.getcwd()
os.chdir("/tmp")  # cwd proses "server" — kalau dipakai, file muncul di /tmp
res = handle_code_run({
    "kode": "open('regcheck.txt','w').write('ok')\nprint('done')",
    "cwd": user_dir,
})
assert "exit=0" in res, res
assert os.path.isfile(os.path.join(user_dir, "regcheck.txt")), os.listdir(user_dir)
assert not os.path.isfile("/tmp/regcheck.txt")
os.chdir(server_cwd)
print("PASS: hasil tool masuk folder user, cwd server tidak tersentuh")
