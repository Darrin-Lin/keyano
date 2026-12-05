"""AGPL-3.0-or-later: build only the Apache-licensed OpenCV image modules."""
from pathlib import Path
import hashlib
import json
import shutil
import subprocess
import tarfile
import urllib.request

URL = 'https://codeload.github.com/opencv/opencv/tar.gz/refs/tags/4.11.0'
SHA = '9a7c11f924eff5f8d8070e297b322ee68b9227e003fd600d4b8122198091665f'
# No video codecs, window system, GPU download, or external Homebrew libraries.
OPTIONS = {
    'BUILD_LIST': 'core,imgproc,imgcodecs,python3', 'BUILD_SHARED_LIBS': 'OFF',
    'BUILD_TESTS': 'OFF', 'BUILD_PERF_TESTS': 'OFF', 'BUILD_EXAMPLES': 'OFF',
    'BUILD_JAVA': 'OFF', 'BUILD_opencv_apps': 'OFF', 'WITH_FFMPEG': 'OFF',
    'WITH_GSTREAMER': 'OFF', 'WITH_AVFOUNDATION': 'OFF', 'WITH_QT': 'OFF',
    'WITH_OPENCL': 'OFF', 'WITH_IPP': 'OFF', 'WITH_ITT': 'OFF',
    'WITH_OPENEXR': 'OFF', 'WITH_JASPER': 'OFF', 'WITH_OPENJPEG': 'OFF',
    'WITH_WEBP': 'OFF', 'WITH_TIFF': 'OFF', 'WITH_JPEG': 'OFF', 'WITH_PNG': 'OFF',
    'WITH_EIGEN': 'OFF', 'WITH_LAPACK': 'OFF', 'WITH_PROTOBUF': 'OFF',
    'WITH_ADE': 'OFF', 'WITH_VTK': 'OFF', 'WITH_OPENGL': 'OFF', 'WITH_QUIRC': 'OFF',
    'BUILD_ZLIB': 'ON', 'CMAKE_BUILD_TYPE': 'Release',
    'CMAKE_OSX_DEPLOYMENT_TARGET': '14.0', 'OPENCV_SKIP_PYTHON_LOADER': 'ON',
}


def build(work, python):
    work, python = work.resolve(), python.absolute()
    archive = work / 'opencv-4.11.0.tar.gz'
    if not archive.exists():
        urllib.request.urlretrieve(URL, archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA:
        raise ValueError('OpenCV source checksum differs')
    source = work / 'opencv-4.11.0'
    if not source.exists():
        with tarfile.open(archive) as stream:
            stream.extractall(work, filter='data')
    numpy = subprocess.check_output([str(python), '-c', 'import numpy;print(numpy.get_include())'], text=True).strip()
    options = OPTIONS | {'PYTHON3_EXECUTABLE': str(python), 'PYTHON3_NUMPY_INCLUDE_DIRS': numpy,
                         'OPENCV_PYTHON3_INSTALL_PATH': str(work / 'minimal-cv')}
    target = work / 'opencv-build'
    subprocess.run(['cmake', '-S', str(source), '-B', str(target)] + ['-D' + k + '=' + v for k, v in options.items()], check=True)
    subprocess.run(['cmake', '--build', str(target), '--parallel', '8'], check=True)
    subprocess.run(['cmake', '--install', str(target), '--prefix', str(work / 'cv-install')], check=True)
    site = Path(subprocess.check_output([str(python), '-c', 'import sysconfig;print(sysconfig.get_paths()["purelib"])'], text=True).strip())
    # Delete the entire precompiled module and its codec closure, never mix builds.
    if (site / 'cv2').exists():
        shutil.rmtree(site / 'cv2')
    for old in site.glob('cv2*.so'):
        old.unlink()
    module = next((work / 'minimal-cv').glob('cv2*.so'))
    shutil.copy2(module, site / module.name)
    return archive
