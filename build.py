from pathlib import Path
import shutil
root = Path(__file__).resolve().parent
out = root / 'dist'
out.mkdir(exist_ok=True)
shutil.copy2(root / 'index.html', out / 'index.html')
shutil.copytree(root / 'src', out / 'src', dirs_exist_ok=True)
shutil.copy2(root / '_headers', out / '_headers')
print('Built dist/')
