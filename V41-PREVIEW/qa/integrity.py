from pathlib import Path
import zipfile,hashlib,json
root=Path(__file__).resolve().parents[2];p=root/'drift_king_v41/s15'
z=zipfile.ZipFile(next(root.glob('library-read*/*.zip')))
names=set(z.namelist());changed=[];identical={}
for f in sorted(p.rglob('*')):
 if not f.is_file() or f.relative_to(p).parts[0] not in ('src','public','tests','tools'):continue
 name='s15/'+f.relative_to(p).as_posix()
 after=f.read_bytes(); before=z.read(name) if name in names else None
 if before!=after:changed.append(str(f.relative_to(p)))
 else:identical[str(f.relative_to(p))]=hashlib.sha256(after).hexdigest()
for name in ('package.json','package-lock.json','index.html','vite.config.js','Play-Night.cmd','Play-Hairpins.cmd','Play-LAN.cmd'):
 assert z.read('s15/'+name)==(p/name).read_bytes(),name
for f in ('physics','controls','chassis','drivetrain','contact','chase','driverView','cars','powertrains','events','scoring','scoreTotals','net','lanNet','lanServer','remotes','setup','cockpitMirror','main','audio','touge','wangan','world','parkingCity','landscape','renderSettings'):
 assert 'src/'+f+'.js' in identical,f
print('Changed runtime/test files:',changed,'unchanged',len(identical))
(Path(__file__).parent/'integrity.json').write_text(json.dumps({'changed':changed,'unchanged_sha256':identical},indent=2))
