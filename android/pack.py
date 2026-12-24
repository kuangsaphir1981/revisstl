"""Assemble l'APK non signé : base aapt2 + classes.dex + assets/public."""
import os
import sys
import zipfile

base, out, dex, assets_dir = sys.argv[1:5]
with zipfile.ZipFile(base, 'r') as zin, zipfile.ZipFile(out, 'w') as zout:
    for item in zin.infolist():
        zout.writestr(item, zin.read(item.filename), compress_type=item.compress_type)
    zout.write(dex, 'classes.dex', compress_type=zipfile.ZIP_STORED)
    for root, _, files in os.walk(assets_dir):
        for name in sorted(files):
            full = os.path.join(root, name)
            arc = 'assets/public/' + os.path.relpath(full, assets_dir).replace('\\', '/')
            zout.write(full, arc, compress_type=zipfile.ZIP_DEFLATED)
print('APK assembled:', out)
