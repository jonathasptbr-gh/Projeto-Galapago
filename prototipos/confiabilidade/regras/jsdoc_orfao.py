import re,os,sys
r=sys.argv[1]; n=0
for d in('web/src','web/tests'):
    for p,_,fs in os.walk(f'{r}/{d}'):
        for f in sorted(fs):
            if not f.endswith('.ts'): continue
            t=open(f'{p}/{f}').read(); 
            for m in re.finditer(r'/\*\*(?:(?!\*/)[\s\S])*\*/[ \t]*\n(?=(\s*)/\*\*)',t):
                l0=t[:m.start()].count('\n')+1; 
                antes=re.sub(r"import[\s\S]*?from '[^']*';|import '[^']*';",'',t[:m.start()]).strip()
                cab = antes=='' 
                if cab: continue
                n+=1; print('  ',f'{p}/{f}'.replace(r+'/web/',''),l0,'|',' '.join(m[0].split())[:120])
print(r,n)
