"""Package extension/ as a VSIX and install it into the portable VSCodium."""
import json, os, subprocess, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
pkg = json.loads((ROOT / "extension" / "package.json").read_text(encoding="utf-8"))
out = ROOT / "download" / f"{pkg['name']}-{pkg['version']}.vsix"
out.parent.mkdir(exist_ok=True)
manifest = f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
 <Metadata><Identity Language="en-US" Id="{pkg['name']}" Version="{pkg['version']}" Publisher="{pkg['publisher']}"/>
 <DisplayName>{pkg['displayName']}</DisplayName><Description>{pkg['description']}</Description></Metadata>
 <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/>
 <Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets>
</PackageManifest>"""
types = '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' + "".join(
    f'<Default Extension="{e}" ContentType="{t}"/>' for e, t in
    [("json", "application/json"), ("js", "application/javascript"), ("css", "text/css"), ("svg", "image/svg+xml"), ("vsixmanifest", "text/xml"), ("py", "text/plain"), ("txt", "text/plain")]) + "</Types>"
with zipfile.ZipFile(out, "w") as z:
    z.writestr("extension.vsixmanifest", manifest)
    z.writestr("[Content_Types].xml", types)
    for f in (ROOT / "extension").rglob("*"):
        if f.is_file():
            z.write(f, "extension/" + f.relative_to(ROOT / "extension").as_posix())
cli = (Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "app") / "bin" / "codium.cmd"
subprocess.run([str(cli), "--install-extension", str(out), "--force"], check=True)
subprocess.run([sys.executable, str(ROOT / "scripts" / "patch_cline.py"), str(cli.parent.parent)], check=False)
