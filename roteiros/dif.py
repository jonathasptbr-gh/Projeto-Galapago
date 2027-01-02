import sys
from resumo import ler
a,b,n,que=sys.argv[1:5]
A,B=ler(a,n),ler(b,n)
f={'larga':lambda x,y:y['larga'] and not x['larga'],'tc':lambda x,y:y['tc']>20,'torto':lambda x,y:y['ang']>30 and not y['larga'],'falta':lambda x,y:y.get('falta',0)>.3}[que]
for k in B:
    if k in A and f(A[k],B[k]): print(k,a,A[k],'\n      ',b,B[k])
