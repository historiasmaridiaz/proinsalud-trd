"""Convierte XLSX local a JSON privado. Python 3.9+, sin dependencias."""
import argparse, collections, datetime as dt, json, pathlib, posixpath, re, zipfile, xml.etree.ElementTree as ET
ROOT=pathlib.Path(__file__).resolve().parents[1]
M={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
R='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
TZ=dt.timezone(dt.timedelta(hours=-5))
def parse(source):
    schema=json.loads((ROOT/'supabase/schema.json').read_text(encoding='utf8'))
    result={t:[] for t in schema}; report={}; warnings=[]
    with zipfile.ZipFile(source) as z:
        def xml(p): return ET.fromstring(z.read(p))
        book=xml('xl/workbook.xml'); rels={x.attrib['Id']:x.attrib['Target'] for x in xml('xl/_rels/workbook.xml.rels')}
        strings=[''.join(t.text or '' for t in si.findall('.//m:t',M)) for si in xml('xl/sharedStrings.xml').findall('m:si',M)] if 'xl/sharedStrings.xml' in z.namelist() else []
        styles=xml('xl/styles.xml'); formats={int(x.attrib['numFmtId']):x.attrib['formatCode'] for x in styles.findall('m:numFmts/m:numFmt',M)}; xfs=[int(x.attrib.get('numFmtId','0')) for x in styles.findall('m:cellXfs/m:xf',M)]
        prop=book.find('m:workbookPr',M); base=dt.datetime(1904,1,1) if prop is not None and prop.attrib.get('date1904') in ('1','true') else dt.datetime(1899,12,30)
        def value(c):
            kind=c.attrib.get('t','n'); v=c.find('m:v',M)
            if kind=='inlineStr': return ''.join(t.text or '' for t in c.findall('.//m:t',M))
            if v is None or v.text is None: return ''
            s=v.text
            if kind=='s': return strings[int(s)]
            if kind=='b': return s=='1'
            if kind in ('str','e','d'): return s
            try: n=float(s)
            except ValueError: return s
            fmt=xfs[int(c.attrib.get('s','0'))]; custom=re.sub(r'"[^"]*"|\\.|\[[^]]*\]','',formats.get(fmt,'')).lower()
            if fmt in range(14,23) or fmt in (45,46,47) or re.search(r'[ydhs]',custom):
                d=base+dt.timedelta(days=n)
                if fmt in (18,19,20,21,45,46,47) or (custom and 'h' in custom and 'y' not in custom and 'd' not in custom): return d.strftime('%H:%M:%S')
                return d.replace(tzinfo=TZ).isoformat(timespec='milliseconds')
            return int(n) if n.is_integer() else n
        for sheet in book.findall('m:sheets/m:sheet',M):
            name=sheet.attrib['name']; target=rels[sheet.attrib[R]]; path=target.lstrip('/') if target.startswith('/') else posixpath.normpath(posixpath.join('xl',target)); rows=xml(path).findall('m:sheetData/m:row',M)
            if name not in schema:
                if rows: warnings.append(f'Hoja no prevista: {name}; revisar manualmente')
                continue
            def cells(row):
                out={}
                for c in row.findall('m:c',M):
                    col=re.match('[A-Z]+',c.attrib['r']).group();out[col]=value(c)
                return out
            if not rows: continue
            headers=cells(rows[0]); expected=schema[name]['headers']; actual=set(headers.values()); missing=set(expected)-actual; extra=actual-set(expected)-{''}
            if missing or extra: warnings.append(f'{name}: faltantes {sorted(missing)}, adicionales {sorted(extra)}')
            pk=schema[name]['pk']; seen=set()
            for row in rows[1:]:
                raw=cells(row); data={h:raw.get(col,'') for col,h in headers.items() if h}; data={h:data.get(h,'') for h in expected} | {h:v for h,v in data.items() if h not in expected}
                if all(v=='' for v in data.values()): continue
                key=str(data.get(pk,''));
                if not key: raise ValueError(f'{name}: fila {row.attrib.get("r")} sin {pk}')
                if key in seen: raise ValueError(f'{name}: clave repetida en fila {row.attrib.get("r")}')
                seen.add(key);result[name].append(data)
            report[name]=len(result[name])
    return result,report,warnings
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('excel');ap.add_argument('--out',default=str(ROOT/'private'/'datos.json'));ap.add_argument('--report-only',action='store_true');a=ap.parse_args();data,report,warnings=parse(a.excel)
    print(json.dumps({'tablas':len(report),'registros':sum(report.values()),'por_tabla':report,'advertencias':warnings},ensure_ascii=False,indent=2))
    if not a.report_only:
        path=pathlib.Path(a.out);path.parent.mkdir(parents=True,exist_ok=True);path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8');print('Datos privados preparados:',path)
