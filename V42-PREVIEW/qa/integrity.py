"""Call with path to V4.1 full zip; compare original source hashes."""
import zipfile,hashlib,json,sys
from pathlib import Path
p=Path(__file__).resolve().parents[2];z=zipfile.ZipFile(sys.argv[1]);names=set(z.namelist());unchanged={};changed=[]
for base in ('src','public','tests','tools'):
 for f in sorted((p/base).rglob('*')):
  if f.is_file():
   r=f.relative_to(p).as_posix();name='s15/'+r;bits=f.read_bytes()
   if name not in names or z.read(name)!=bits:changed.append(r)
   else:unchanged[r]=hashlib.sha256(bits).hexdigest()
for f in ('physics','controls','chassis','drivetrain','contact','chase','driverView','cars','powertrains','events','scoring','scoreTotals','net','lanNet','lanServer','remotes','setup','cockpitMirror','cockpitDriverV3','audio','world','wangan','activeFleet','vehicle','fleet','s15Mesh'):
 assert 'src/'+f+'.js' in unchanged,f
for f in ('package-lock.json','index.html','vite.config.js','Play-Night.cmd','Play-Hairpins.cmd','Play-LAN.cmd'):
 assert z.read('s15/'+f)==(p/f).read_bytes(),f
print('Changed',changed,'identical',len(unchanged));(Path(__file__).parent/'integrity.json').write_text(json.dumps({'changed':changed,'unchanged_sha256':unchanged},indent=2))
