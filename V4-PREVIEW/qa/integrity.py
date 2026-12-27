from pathlib import Path
import zipfile,glob,hashlib,re,json
base=Path(__file__).resolve().parents[1]/'s15'; root=base.parents[1]; z=zipfile.ZipFile(next(root.glob('library-read*/*.zip')))
same={}
for f in 'physics controls chassis drivetrain contact chase driverView cars powertrains events scoring scoreTotals net lanNet lanServer remotes setup'.split():
 p='src/'+f+'.js'; before=z.read('s15/'+p);after=(base/p).read_bytes();same[p]={'same':before==after,'sha256':hashlib.sha256(after).hexdigest()}
for p in ('package-lock.json','package.json'):
 before=z.read('s15/'+p);after=(base/p).read_bytes();same[p]={'same':before==after,'sha256':hashlib.sha256(after).hexdigest()}
funcs={}
for f,names in {'touge':'buildControlPoints sampleTougeCurve findSpawnSample makeNearest makeDrive hairpinCourse','wangan':'buildControlPoints sampleWanganCurve findSpawnSample makeNearest makeDrive','world':'nearRoad makeNearest makeDrive'}.items():
 p='src/'+f+'.js';old=z.read('s15/'+p).decode().replace('\r\n','\n');new=(base/p).read_text()
 def extract(s,n):
  m=re.search(r'^(?:export )?function '+n+r'\(',s,re.M);assert m,(p,n)
  e=re.search(r'^}',s[m.end():],re.M);assert e,(p,n)
  return s[m.start():m.end()+e.end()]
 for n in names.split(): funcs[p+':'+n]={'same':extract(old,n)==extract(new,n),'sha256':hashlib.sha256(extract(new,n).encode()).hexdigest()}
result={'byte_identical':same,'route_functions_identical_after_normalizing_newlines':funcs}
print(json.dumps({k:[n for n,v in d.items() if not v['same']] for k,d in result.items()}));(Path(__file__).parent/'source-integrity-v4.json').write_text(json.dumps(result,indent=2))
assert all(d['same'] for d in same.values());assert all(d['same'] for d in funcs.values())
