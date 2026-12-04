"""Install the pinned official offline OMR engine into this project only."""
from pathlib import Path
import hashlib, platform, subprocess, urllib.request
root=Path(__file__).resolve().parent.parent
if platform.system()!='Darwin' or platform.machine()!='arm64':
    raise SystemExit('This setup currently verifies Apple Silicon macOS only.')
build=root/'build';build.mkdir(exist_ok=True)
target=root/'vendor/omr';target.mkdir(parents=True,exist_ok=True)
def download(url,path,digest=None):
    subprocess.run(['curl','-fL','--retry','2',url,'-o',str(path)],check=True)
    if digest and hashlib.sha256(path.read_bytes()).hexdigest()!=digest:
        path.unlink();raise SystemExit('Downloaded file checksum mismatch')
dmg=build/'Audiveris-5.11.0-macosx-arm64.dmg'
digest='17491af8b6d40153b031dd1f0815e37213f0999ef23f10586af46706e59b2eb6'
if not dmg.exists() or hashlib.sha256(dmg.read_bytes()).hexdigest()!=digest:
    download('https://github.com/Audiveris/audiveris/releases/download/5.11.0/'+dmg.name,dmg,digest)
mount=build/'audiveris-volume'
with (build/'audiveris-mount.log').open('wb') as log:
    subprocess.run(['hdiutil','attach','-nobrowse','-readonly','-mountpoint',str(mount),str(dmg)],input=b'Y\n',stdout=log,check=True)
try:subprocess.run(['ditto',str(mount/'Audiveris.app'),str(target/'Audiveris.app')],check=True)
finally:subprocess.run(['hdiutil','detach',str(mount)],check=True)
base='https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/923915d4ced2a7235221788285785a29c4a42d4a/'
download(base+'eng.traineddata',target/'eng.traineddata','7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2')
download(base+'LICENSE',target/'TESSDATA-LICENSE.txt')
download('https://raw.githubusercontent.com/Audiveris/audiveris/5.11.0/LICENSE',target/'LICENSE.txt')
print('Offline Audiveris and English OCR data ready in vendor/omr/')
