"""Put the ZingZao logo on the portable VSCodium: exe/window icon, watermark and small logos.

    python scripts/brand.py            # close ZingZao first
    python scripts/brand.py --remove
"""
import ctypes
import io
import json
import shutil
import struct
import sys
from ctypes import wintypes
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
LOGO = ROOT / "kit" / "practice" / "logo.svg"
SIZES = [16, 24, 32, 48, 64, 128, 256]
BOLT = [(63, 1), (23, 57), (47, 57), (37, 99), (79, 40), (55, 40), (69, 1)]  # as in logo.svg


def render(size):
    """The logo.svg shape (ring cut by a bolt, gold gradient), drawn at 4x and scaled down."""
    big = size * 4
    pt = lambda x, y: ((50 + (x - 50) * .86) * big / 100, (50 + (y - 50) * .86) * big / 100)
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse([pt(6.5, 6.5), pt(93.5, 93.5)], fill=255)
    draw.ellipse([pt(19.5, 19.5), pt(80.5, 80.5)], fill=0)
    bolt = [pt(*p) for p in BOLT]
    draw.line(bolt + bolt[:2], fill=0, width=round(12 * .86 * big / 100))
    draw.polygon(bolt, fill=255)
    stops = [(0, (255, 243, 196)), (.45, (240, 201, 78)), (1, (184, 134, 11))]
    ramp = Image.new("RGB", (256, 1))
    for i in range(256):
        t = i / 255
        (a, ca), (b, cb) = next((s, e) for s, e in zip(stops, stops[1:]) if t <= e[0])
        ramp.putpixel((i, 0), tuple(round(x + (y - x) * (t - a) / (b - a)) for x, y in zip(ca, cb)))
    diagonal = Image.new("L", (256, 256))
    diagonal.putdata([(x + y) // 2 for y in range(256) for x in range(256)])
    gold = Image.merge("RGB", [diagonal.point([ramp.getpixel((i, 0))[c] for i in range(256)]) for c in range(3)])
    image = gold.resize((big, big)).convert("RGBA")
    image.putalpha(mask)
    return image.resize((size, size), Image.LANCZOS)


def png(size):
    out = io.BytesIO()
    render(size).save(out, "PNG")
    return out.getvalue()


def ico():
    images = [png(s) for s in SIZES]
    offset = 6 + 16 * len(SIZES)
    head = struct.pack("<HHH", 0, 1, len(SIZES))
    for size, data in zip(SIZES, images):
        head += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
    return head + b"".join(images)


def targets(app):
    """Every logo file in the app -> its ZingZao replacement."""
    svg = LOGO.read_bytes()
    faint = svg.replace(b'viewBox="0 0 100 100"', b'viewBox="0 0 100 100" opacity="0.16"')
    for path in app.glob("**/resources/app/resources/win32/code*"):
        if path.name == "code.ico":
            yield path, ico()
        elif path.name in ("code_70x70.png", "code_150x150.png"):
            yield path, png(int(path.stem.split("x")[-1]))
    for path in app.glob("**/resources/app/out/**/code-icon.svg"):
        yield path, svg
    for path in app.glob("**/resources/app/out/**/letterpress*.svg"):
        yield path, faint


NAMES = {"nameShort": "ZingZao", "nameLong": "ZingZao"}


def rename(app, restore=False):
    """The names shown in the title bar, About box and menus. Ids and folders are left alone."""
    for path in Path(app).glob("**/resources/app/product.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        if restore:
            data.update(data.pop("zingOriginalNames", {}))
        else:
            data.setdefault("zingOriginalNames", {k: data[k] for k in NAMES if k in data})
            data.update(NAMES)
        path.write_text(json.dumps(data, indent="	"), encoding="utf-8")


def rename_version(raw):
    """Task Manager's name lives in the exe's version block; pad so every offset stays put."""
    old = "VSCodium\0".encode("utf-16-le")
    return raw.replace(old, "ZingZao".encode("utf-16-le").ljust(len(old), b"\0"))


def set_exe_name(exe):
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    H, P = wintypes.HMODULE, ctypes.c_void_p
    k.LoadLibraryExW.restype, k.LoadLibraryExW.argtypes = H, [wintypes.LPCWSTR, wintypes.HANDLE, wintypes.DWORD]
    k.FindResourceExW.restype, k.FindResourceExW.argtypes = P, [H, P, P, wintypes.WORD]
    k.LoadResource.restype, k.LoadResource.argtypes = P, [H, P]
    k.LockResource.restype, k.LockResource.argtypes = P, [P]
    k.SizeofResource.argtypes = [H, P]
    k.FreeLibrary.argtypes = [H]
    k.BeginUpdateResourceW.restype, k.BeginUpdateResourceW.argtypes = wintypes.HANDLE, [wintypes.LPCWSTR, wintypes.BOOL]
    k.UpdateResourceW.argtypes = [wintypes.HANDLE, P, P, wintypes.WORD, ctypes.c_char_p, wintypes.DWORD]
    k.EndUpdateResourceW.argtypes = [wintypes.HANDLE, wintypes.BOOL]
    module = k.LoadLibraryExW(str(exe), None, 2)
    found = []
    for lang in (1033, 0, 1024):
        res = k.FindResourceExW(module, 16, 1, lang)
        if res:
            raw = ctypes.string_at(k.LockResource(k.LoadResource(module, res)), k.SizeofResource(module, res))
            found.append((lang, rename_version(raw)))
    k.FreeLibrary(module)
    if not found:
        raise OSError("No version information found in " + str(exe))
    handle = k.BeginUpdateResourceW(str(exe), False)
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    ok = all([k.UpdateResourceW(handle, 16, 1, lang, data, len(data)) for lang, data in found])
    if not k.EndUpdateResourceW(handle, not ok) or not ok:
        raise ctypes.WinError(ctypes.get_last_error())


def set_exe_icon(exe):
    """Replace the icon stored inside the .exe (taskbar and window icon) via the Windows resource API."""
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    LPCWSTR, H = wintypes.LPCWSTR, wintypes.HMODULE
    NAME = ctypes.c_void_p
    k.LoadLibraryExW.restype, k.LoadLibraryExW.argtypes = H, [LPCWSTR, wintypes.HANDLE, wintypes.DWORD]
    ENUMNAME = ctypes.WINFUNCTYPE(wintypes.BOOL, H, NAME, NAME, NAME)
    ENUMLANG = ctypes.WINFUNCTYPE(wintypes.BOOL, H, NAME, NAME, wintypes.WORD, NAME)
    k.EnumResourceNamesW.argtypes = [H, NAME, ENUMNAME, NAME]
    k.EnumResourceLanguagesW.argtypes = [H, NAME, NAME, ENUMLANG, NAME]
    k.FreeLibrary.argtypes = [H]
    k.BeginUpdateResourceW.restype, k.BeginUpdateResourceW.argtypes = wintypes.HANDLE, [LPCWSTR, wintypes.BOOL]
    k.UpdateResourceW.argtypes = [wintypes.HANDLE, NAME, NAME, wintypes.WORD, ctypes.c_char_p, wintypes.DWORD]
    k.EndUpdateResourceW.argtypes = [wintypes.HANDLE, wintypes.BOOL]

    module = k.LoadLibraryExW(str(exe), None, 2)  # load as data only
    groups = []

    def on_name(mod, kind, name, _):
        value = name if name < 0x10000 else ctypes.create_unicode_buffer(ctypes.wstring_at(name))
        langs = []
        k.EnumResourceLanguagesW(mod, kind, name, ENUMLANG(lambda *a: langs.append(a[3]) or True), None)
        groups.append((value, langs))
        return False  # only the first group: the application icon

    k.EnumResourceNamesW(module, 14, ENUMNAME(on_name), None)
    k.FreeLibrary(module)
    if not groups:
        raise OSError("No icon found in " + str(exe))
    name, langs = groups[0]
    name = name if isinstance(name, int) else ctypes.cast(name, NAME)

    handle = k.BeginUpdateResourceW(str(exe), False)
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    group = struct.pack("<HHH", 0, 1, len(SIZES))
    ok = True
    for number, size in enumerate(SIZES):
        data, ident = png(size), 700 + number  # ids unused by the original icons
        group += struct.pack("<BBBBHHIH", size % 256, size % 256, 0, 0, 1, 32, len(data), ident)
        for lang in langs:
            ok &= bool(k.UpdateResourceW(handle, 3, ident, lang, data, len(data)))
    for lang in langs:
        ok &= bool(k.UpdateResourceW(handle, 14, name, lang, group, len(group)))
    if not k.EndUpdateResourceW(handle, not ok) or not ok:
        raise ctypes.WinError(ctypes.get_last_error())


def apply(app):
    for path, data in targets(Path(app)):
        backup = path.with_name(path.name + ".orig")
        if not backup.exists():
            shutil.copyfile(path, backup)
        path.write_bytes(data)
    exe = Path(app) / "VSCodium.exe"
    if exe.is_file():
        backup = exe.with_name(exe.name + ".orig")
        if not backup.exists():
            shutil.copyfile(exe, backup)
        else:
            shutil.copyfile(backup, exe)
        set_exe_icon(exe)
        set_exe_name(exe)
    rename(app)


def remove(app):
    rename(app, restore=True)
    for backup in list(Path(app).rglob("*.orig")):
        if backup.name.startswith(("code", "letterpress", "VSCodium.exe")):
            shutil.move(str(backup), str(backup.with_suffix("")))


if __name__ == "__main__":
    if "--remove" in sys.argv:
        remove(ROOT / "app")
        print("Original logos restored.")
    else:
        apply(ROOT / "app")
        print("ZingZao logo and name applied.")
